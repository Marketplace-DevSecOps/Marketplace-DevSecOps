<#
.SYNOPSIS
  Evidence export, then terraform destroy (main, then bootstrap), then verification queries.
.DESCRIPTION
  DESTRUCTIVE. Run only after the Thursday presentation.
  Order:
    1. Export evidence locally (evidence bucket, audit bucket incl. CloudTrail digests,
       terraform outputs, alarm and compliance snapshots). Nothing is destroyed if this fails.
    2. Set force_destroy on the evidence/audit buckets, destroy infra/main.
    3. Destroy infra/bootstrap (state bucket, force_destroy=true).
    4. Run read-only verification queries proving nothing billable remains.
  Use -ExportOnly to stop after step 1, -VerifyOnly to run step 4 only.
  The account id is read from STS and never written to a file in the repo.
.EXAMPLE
  pwsh -File infra/scripts/teardown.ps1 -ExportOnly
  pwsh -File infra/scripts/teardown.ps1
  pwsh -File infra/scripts/teardown.ps1 -VerifyOnly
#>
[CmdletBinding()]
param(
  [string]$Region = 'eu-north-1',
  [string]$EdgeRegion = 'us-east-1',
  [string]$Name = 'marketplace-staging',
  [string]$EvidenceDir = (Join-Path (Get-Location) 'teardown-evidence'),
  [switch]$ExportOnly,
  [switch]$VerifyOnly,
  [switch]$AutoApprove
)
$ErrorActionPreference = 'Stop'
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..')
$mainDir = Join-Path $repoRoot 'infra\main'
$bootDir = Join-Path $repoRoot 'infra\bootstrap'

function Step([string]$t) { Write-Host ""; Write-Host "== $t" -ForegroundColor Cyan }
function Invoke-AwsCli {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$CliArgs)
  $out = & aws @CliArgs 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw "aws $($CliArgs -join ' ') failed: $($out.Trim())" }
  return $out.Trim()
}
function Invoke-AwsCliSoft {
  param([Parameter(ValueFromRemainingArguments = $true)][string[]]$CliArgs)
  $out = & aws @CliArgs 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { return "ERROR: $($out.Trim())" }
  return $out.Trim()
}
function Show([string]$label, [string]$value, [string]$expect) {
  $v = if ([string]::IsNullOrWhiteSpace($value)) { '(none)' } else { $value }
  $ok = ($v -eq '(none)' -or $v -eq '[]' -or $v -eq 'None')
  $color = if ($ok) { 'Green' } else { 'Yellow' }
  Write-Host ("  {0,-34} {1}" -f $label, ($v -replace "\s+", ' ')) -ForegroundColor $color
  if (-not $ok -and $expect) { Write-Host ("     expected: {0}" -f $expect) -ForegroundColor DarkYellow }
}

if (-not (Get-Command aws -ErrorAction SilentlyContinue)) { throw 'aws CLI not found in PATH.' }
$account = Invoke-AwsCli @('sts', 'get-caller-identity', '--query', 'Account', '--output', 'text')
$arn = Invoke-AwsCli @('sts', 'get-caller-identity', '--query', 'Arn', '--output', 'text')
Write-Host ("Active identity: {0} (account ...{1}), region {2}" -f ($arn -replace $account, '************'), $account.Substring($account.Length - 4), $Region)

$evidenceBucket = "$Name-evidence-$account-$Region"
$auditBucket = "$Name-audit-$account-$Region"
$stateBucket = "marketplace-tfstate-$account-$Region"

function Export-Evidence {
  Step "1. Evidence export to $EvidenceDir"
  New-Item -ItemType Directory -Force -Path $EvidenceDir | Out-Null
  foreach ($b in @($evidenceBucket, $auditBucket)) {
    $dest = Join-Path $EvidenceDir $b.Replace($account, 'ACCOUNT')
    New-Item -ItemType Directory -Force -Path $dest | Out-Null
    Write-Host "  sync s3://$b -> $dest"
    Invoke-AwsCli @('s3', 'sync', "s3://$b", $dest, '--region', $Region, '--no-progress') | Out-Null
  }
  $snap = Join-Path $EvidenceDir 'snapshots'
  New-Item -ItemType Directory -Force -Path $snap | Out-Null
  Push-Location $mainDir
  try {
    $outputs = terraform output -json
    if ($LASTEXITCODE -ne 0) { throw 'terraform output (main) failed: refusing to destroy without evidence' }
    $outputs | Out-File -Encoding ascii (Join-Path $snap 'terraform-outputs.json')
  } finally { Pop-Location }
  Invoke-AwsCliSoft @('cloudwatch', 'describe-alarms', '--alarm-name-prefix', $Name, '--region', $Region, '--output', 'json') | Out-File -Encoding ascii (Join-Path $snap 'alarms.json')
  Invoke-AwsCliSoft @('cloudwatch', 'describe-alarm-history', '--history-item-type', 'StateUpdate', '--region', $Region, '--output', 'json') | Out-File -Encoding ascii (Join-Path $snap 'alarm-history.json')
  Invoke-AwsCliSoft @('configservice', 'describe-compliance-by-config-rule', '--region', $Region, '--output', 'json') | Out-File -Encoding ascii (Join-Path $snap 'config-compliance.json')
  Invoke-AwsCliSoft @('cloudtrail', 'get-trail-status', '--name', "$Name-trail", '--region', $Region, '--output', 'json') | Out-File -Encoding ascii (Join-Path $snap 'cloudtrail-status.json')
  $iid = Invoke-AwsCliSoft @('ec2', 'describe-instances', '--filters', 'Name=tag:Project,Values=marketplace', 'Name=instance-state-name,Values=running', '--query', 'Reservations[0].Instances[0].InstanceId', '--region', $Region, '--output', 'text')
  Invoke-AwsCliSoft @('ssm', 'describe-instance-patch-states', '--instance-ids', $iid, '--region', $Region, '--output', 'json') | Out-File -Encoding ascii (Join-Path $snap 'patch-state.json')
  Invoke-AwsCliSoft @('cloudwatch', 'get-dashboard', '--dashboard-name', "$Name-overview", '--region', $Region, '--output', 'json') | Out-File -Encoding ascii (Join-Path $snap 'dashboard.json')
  $count = (Get-ChildItem $EvidenceDir -Recurse -File | Measure-Object).Count
  if ($count -lt 1) { throw 'Export produced no file: refusing to continue.' }
  Write-Host "  exported $count files. Keep this folder OUT of git (it may contain account details)." -ForegroundColor Green
}

function Confirm-Destroy {
  if ($AutoApprove) { return }
  Write-Host ''
  Write-Host 'About to DESTROY infra/main and infra/bootstrap in the active account.' -ForegroundColor Red
  $a = Read-Host 'Type DESTROY to continue'
  if ($a -ne 'DESTROY') { throw 'Aborted by user.' }
}

function Destroy-Stacks {
  Step '2. Destroy infra/main'
  Push-Location $mainDir
  try {
    $bucket = (terraform -chdir=$bootDir output -raw state_bucket_name)
    if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($bucket)) { throw 'terraform output (state bucket) failed' }
    terraform init -input=false "-backend-config=bucket=$bucket"
    if ($LASTEXITCODE -ne 0) { throw 'terraform init (main) failed' }
    # force_destroy is a state attribute: apply it before destroying the buckets.
    terraform apply -input=false -auto-approve -var force_destroy_buckets=true -target=aws_s3_bucket.audit -target=aws_s3_bucket.evidence
    if ($LASTEXITCODE -ne 0) { throw 'terraform apply (force_destroy_buckets) failed' }
    terraform destroy -input=false -auto-approve -var force_destroy_buckets=true
    if ($LASTEXITCODE -ne 0) { throw 'terraform destroy (main) failed: re-run the script, destroy is idempotent' }
  } finally { Pop-Location }
  Step '3. Destroy infra/bootstrap (state bucket)'
  Push-Location $bootDir
  try {
    terraform apply -input=false -auto-approve -var force_destroy=true -target=aws_s3_bucket.state
    if ($LASTEXITCODE -ne 0) { throw 'terraform apply (force_destroy) failed' }
    terraform destroy -input=false -auto-approve -var force_destroy=true
    if ($LASTEXITCODE -ne 0) { throw 'terraform destroy (bootstrap) failed' }
  } finally { Pop-Location }
}

function Verify-Clean {
  Step '4. Verification (everything below must be empty / (none))'
  $r = @('--region', $Region, '--output', 'text')
  Show 'EC2 instances (not terminated)' (Invoke-AwsCliSoft (@('ec2', 'describe-instances', '--filters', 'Name=tag:Project,Values=marketplace', 'Name=instance-state-name,Values=pending,running,stopping,stopped', '--query', 'Reservations[].Instances[].InstanceId') + $r)) 'terminate'
  Show 'EBS volumes' (Invoke-AwsCliSoft (@('ec2', 'describe-volumes', '--filters', 'Name=tag:Project,Values=marketplace', '--query', 'Volumes[].VolumeId') + $r)) 'delete'
  Show 'Elastic IPs' (Invoke-AwsCliSoft (@('ec2', 'describe-addresses', '--query', 'Addresses[].AllocationId') + $r)) 'release'
  Show 'NAT gateways (available)' (Invoke-AwsCliSoft (@('ec2', 'describe-nat-gateways', '--filter', 'Name=state,Values=available,pending', '--query', 'NatGateways[].NatGatewayId') + $r)) 'none ever created'
  Show 'VPCs tagged marketplace' (Invoke-AwsCliSoft (@('ec2', 'describe-vpcs', '--filters', 'Name=tag:Project,Values=marketplace', '--query', 'Vpcs[].VpcId') + $r)) 'delete'
  Show 'ECR repositories' (Invoke-AwsCliSoft (@('ecr', 'describe-repositories', '--query', 'repositories[?starts_with(repositoryName,`marketplace`)].repositoryName') + $r)) 'delete'
  Show 'CloudFront distributions' (Invoke-AwsCliSoft @('cloudfront', 'list-distributions', '--query', 'DistributionList.Items[].Id', '--output', 'text')) 'disable then delete (can take 15 min)'
  Show 'WAF web ACLs (CLOUDFRONT)' (Invoke-AwsCliSoft @('wafv2', 'list-web-acls', '--scope', 'CLOUDFRONT', '--region', $EdgeRegion, '--query', 'WebACLs[].Name', '--output', 'text')) 'delete'
  Show 'S3 buckets (marketplace-*)' (Invoke-AwsCliSoft @('s3api', 'list-buckets', '--query', 'Buckets[?starts_with(Name,`marketplace-`)].Name', '--output', 'text')) 'empty and delete'
  Show 'Log groups eu-north-1' (Invoke-AwsCliSoft (@('logs', 'describe-log-groups', '--log-group-name-prefix', '/marketplace', '--query', 'logGroups[].logGroupName') + $r)) 'delete'
  Show 'Log groups us-east-1 (WAF)' (Invoke-AwsCliSoft @('logs', 'describe-log-groups', '--log-group-name-prefix', 'aws-waf-logs-marketplace', '--region', $EdgeRegion, '--query', 'logGroups[].logGroupName', '--output', 'text')) 'delete'
  Show 'CloudWatch alarms' (Invoke-AwsCliSoft (@('cloudwatch', 'describe-alarms', '--alarm-name-prefix', 'marketplace', '--query', 'MetricAlarms[].AlarmName') + $r)) 'delete'
  Show 'CloudTrail trails' (Invoke-AwsCliSoft (@('cloudtrail', 'describe-trails', '--query', 'trailList[].Name') + $r)) 'delete'
  Show 'Config recorders' (Invoke-AwsCliSoft (@('configservice', 'describe-configuration-recorders', '--query', 'ConfigurationRecorders[].name') + $r)) 'delete'
  Show 'Config rules' (Invoke-AwsCliSoft (@('configservice', 'describe-config-rules', '--query', 'ConfigRules[].ConfigRuleName') + $r)) 'delete'
  Show 'SNS topics' (Invoke-AwsCliSoft (@('sns', 'list-topics', '--query', 'Topics[?contains(TopicArn,`marketplace`)].TopicArn') + $r)) 'delete'
  Show 'SSM parameters /marketplace' (Invoke-AwsCliSoft (@('ssm', 'describe-parameters', '--parameter-filters', 'Key=Name,Option=BeginsWith,Values=/marketplace', '--query', 'Parameters[].Name') + $r)) 'delete'
  Show 'Budgets' (Invoke-AwsCliSoft @('budgets', 'describe-budgets', '--account-id', $account, '--query', 'Budgets[].BudgetName', '--output', 'text')) 'delete'
  Show 'IAM roles marketplace-*' (Invoke-AwsCliSoft @('iam', 'list-roles', '--query', 'Roles[?starts_with(RoleName,`marketplace`)].RoleName', '--output', 'text')) 'delete'
  Show 'GitHub OIDC providers' (Invoke-AwsCliSoft @('iam', 'list-open-id-connect-providers', '--query', 'OpenIDConnectProviderList[].Arn', '--output', 'text')) 'delete'
  Write-Host ''
  Write-Host '  KMS key (pending deletion is expected, 7-day window; no cost while pending):'
  $keys = Invoke-AwsCliSoft (@('kms', 'list-aliases', '--query', 'Aliases[?starts_with(AliasName,`alias/marketplace`)].AliasName') + $r)
  Show 'KMS aliases marketplace' $keys 'alias removed; key shows PendingDeletion'
  Write-Host ''
  Write-Host 'Manual steps left (not scripted on purpose):' -ForegroundColor Yellow
  Write-Host '  1. aws iam list-access-keys --user-name Mohamed ; aws iam delete-access-key ... (then remove local keys: aws configure)'
  Write-Host '  2. Remove AdministratorAccess from user Mohamed (aws iam detach-user-policy ...)'
  Write-Host '  3. Next day: Billing > Cost Explorer, check the daily cost is back to ~0.'
}

if ($VerifyOnly) { Verify-Clean; return }
Export-Evidence
if ($ExportOnly) { Write-Host 'Export done (-ExportOnly): nothing destroyed.' -ForegroundColor Green; return }
Confirm-Destroy
Destroy-Stacks
Verify-Clean
