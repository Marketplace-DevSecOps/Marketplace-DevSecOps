# Coverage harness, run from the repository root. All cloud commands are mocked by the suite.
$ErrorActionPreference = 'Stop'
Import-Module Pester -MaximumVersion 4.99 -ErrorAction Stop
$result = Invoke-Pester -Script "$PSScriptRoot/teardown.test.ps1" `
  -CodeCoverage "$PSScriptRoot/teardown.ps1" -PassThru
if ($result.FailedCount -gt 0 -or $result.PassedCount -eq 0) { throw 'Offline teardown tests failed' }
$coverage = $result.CodeCoverage
if ($coverage.NumberOfCommandsAnalyzed -eq 0) { throw 'No PowerShell coverage was collected' }
$hit = @{}
foreach ($command in $coverage.HitCommands) { $hit[[int]$command.Line] = $true }
$lines = @($coverage.HitCommands) + @($coverage.MissedCommands) | Select-Object -ExpandProperty Line -Unique | Sort-Object
$document = [System.Xml.XmlDocument]::new()
$report = $document.CreateElement('coverage')
$report.SetAttribute('version', '1')
$document.AppendChild($report) | Out-Null
$file = $document.CreateElement('file')
$file.SetAttribute('path', 'infra/scripts/teardown.ps1')
$report.AppendChild($file) | Out-Null
foreach ($number in $lines) {
  $line = $document.CreateElement('lineToCover')
  $line.SetAttribute('lineNumber', [string]$number)
  $line.SetAttribute('covered', [string]([bool]$hit[[int]$number]).ToString().ToLowerInvariant())
  $file.AppendChild($line) | Out-Null
}
$directory = Join-Path (Get-Location) 'coverage/ops'
New-Item -ItemType Directory -Force -Path $directory | Out-Null
$document.Save((Join-Path $directory 'powershell.xml'))
Write-Host "Offline teardown tests: $($result.PassedCount) passed; $($coverage.NumberOfCommandsExecuted)/$($coverage.NumberOfCommandsAnalyzed) commands covered."
