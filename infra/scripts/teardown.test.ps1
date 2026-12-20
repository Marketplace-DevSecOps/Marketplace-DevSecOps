# Offline only: both external commands are replaced before the script is invoked.
Describe 'Teardown preserves evidence and stops safely on failures' {
  BeforeEach {
    $global:teardownTest = @{}
    $script:source = Join-Path $PSScriptRoot 'teardown.ps1'
    $global:teardownTest.calls = [System.Collections.Generic.List[string]]::new()
    $global:teardownTest.failAws = ''
    $global:teardownTest.failTerraform = ''
    $global:teardownTest.answer = 'DESTROY'
    $global:teardownTest.verificationValue = '[]'
    $script:evidence = Join-Path $TestDrive 'evidence'
    # Stubs make mocking possible on runners with neither CLI installed.
    function global:aws { throw 'Unmocked AWS command is forbidden in tests' }
    function global:terraform { throw 'Unmocked Terraform command is forbidden in tests' }
    Mock aws {
      $command = $args -join ' '
      $global:teardownTest.calls.Add("aws $command")
      $global:LASTEXITCODE = 0
      if ($global:teardownTest.failAws -and $command.Contains($global:teardownTest.failAws)) {
        $global:LASTEXITCODE = 1
        return 'Fictional CLI error'
      }
      if ($command.Contains('--query Account')) { return '123456789012' }
      if ($command.Contains('--query Arn')) { return 'arn:aws:iam::123456789012:role/fictional-test' }
      if ($command.StartsWith('s3 sync')) { return 'Fictional evidence export' }
      return $global:teardownTest.verificationValue
    }
    Mock terraform {
      $command = $args -join ' '
      $global:teardownTest.calls.Add("terraform $command")
      $global:LASTEXITCODE = 0
      if ($global:teardownTest.failTerraform -and $command.Contains($global:teardownTest.failTerraform)) {
        $global:LASTEXITCODE = 1
        return 'Fictional Terraform error'
      }
      if ($command.Contains('state_bucket_name')) { return 'fictional-state-bucket' }
      return '{}'
    }
    Mock Read-Host { return $global:teardownTest.answer }
  }

  AfterEach {
    Remove-Item Function:\global:aws, Function:\global:terraform -ErrorAction SilentlyContinue
  }

  It 'exports snapshots without applying or destroying either stack' {
    & $script:source -ExportOnly -EvidenceDir $script:evidence
    Test-Path (Join-Path $script:evidence 'snapshots/terraform-outputs.json') | Should Be $true
    @($global:teardownTest.calls | Where-Object { $_ -match 'terraform (apply|destroy)' }).Count | Should Be 0
    @($global:teardownTest.calls | Where-Object { $_ -match '^aws s3 sync s3://marketplace-staging-' }).Count | Should Be 2
    Assert-MockCalled Read-Host -Times 0 -Exactly -Scope It
  }

  It 'verifies without exporting, prompting or destroying' {
    & $script:source -VerifyOnly
    @($global:teardownTest.calls | Where-Object { $_ -match '^terraform |^aws s3 sync' }).Count | Should Be 0
    @($global:teardownTest.calls | Where-Object { $_ -match '^aws ec2 describe-instances' }).Count | Should Be 1
    Assert-MockCalled Read-Host -Times 0 -Exactly -Scope It
  }

  It 'exports first, destroys main before bootstrap, and verifies last' {
    & $script:source -AutoApprove -EvidenceDir $script:evidence
    $destroy = @($global:teardownTest.calls | Where-Object { $_ -like 'terraform destroy*' })
    $destroy.Count | Should Be 2
    $destroy[0] | Should Match 'force_destroy_buckets=true'
    $destroy[1] | Should Match 'force_destroy=true'
    $global:teardownTest.calls[0] | Should Match '^aws sts '
    $global:teardownTest.calls[$global:teardownTest.calls.Count - 1] | Should Match '^aws kms list-aliases'
    Assert-MockCalled Read-Host -Times 0 -Exactly -Scope It
  }

  It 'requires the exact confirmation before destruction' {
    $global:teardownTest.answer = 'no'
    { & $script:source -EvidenceDir $script:evidence } | Should Throw 'Aborted by user'
    @($global:teardownTest.calls | Where-Object { $_ -match 'terraform (apply|destroy)' }).Count | Should Be 0
    Assert-MockCalled Read-Host -Times 1 -Exactly -Scope It
  }

  It 'accepts an explicit interactive confirmation' {
    & $script:source -EvidenceDir $script:evidence
    Assert-MockCalled Read-Host -Times 1 -Exactly -Scope It
    @($global:teardownTest.calls | Where-Object { $_ -like 'terraform destroy*' }).Count | Should Be 2
  }

  It 'stops when the evidence bucket cannot be exported' {
    $global:teardownTest.failAws = 's3 sync'
    { & $script:source -AutoApprove -EvidenceDir $script:evidence } | Should Throw 'failed'
    @($global:teardownTest.calls | Where-Object { $_ -match '^terraform ' }).Count | Should Be 0
  }

  It 'stops when Terraform outputs cannot be exported' {
    $global:teardownTest.failTerraform = 'output -json'
    { & $script:source -AutoApprove -EvidenceDir $script:evidence } | Should Throw 'refusing to destroy'
    @($global:teardownTest.calls | Where-Object { $_ -match 'terraform (apply|destroy)' }).Count | Should Be 0
  }

  It 'stops on each Terraform failure and restores the working directory' {
    $location = Get-Location
    foreach ($failure in @('output -raw', 'init -input', 'apply -input=false -auto-approve -var force_destroy_buckets',
      'destroy -input=false -auto-approve -var force_destroy_buckets',
      'apply -input=false -auto-approve -var force_destroy=true', 'destroy -input=false -auto-approve -var force_destroy=true')) {
      $global:teardownTest.failTerraform = $failure
      $global:teardownTest.calls.Clear()
      { & $script:source -AutoApprove -EvidenceDir $script:evidence } | Should Throw 'failed'
      (Get-Location).Path | Should Be $location.Path
      $global:teardownTest.calls[$global:teardownTest.calls.Count - 1] | Should Match ([regex]::Escape($failure))
    }
  }

  It 'keeps verification errors visible without attempting a mutation' {
    $global:teardownTest.failAws = 'describe-volumes'
    $global:teardownTest.verificationValue = 'fictional-resource-still-present'
    & $script:source -VerifyOnly
    @($global:teardownTest.calls | Where-Object { $_ -match '^terraform |^aws s3 sync' }).Count | Should Be 0
  }
}
