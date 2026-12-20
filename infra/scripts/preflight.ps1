<#
.SYNOPSIS
  Read-only AWS preflight: identity, region/SCP probes, MFA and budget checks.

.DESCRIPTION
  Run this BEFORE `terraform apply`. It only issues List/Describe/Get calls and
  never creates, changes or deletes anything. Each probe prints ALLOWED or
  BLOCKED (AccessDenied / explicit SCP deny / region disabled). Output doubles
  as evidence of the account's organization-level constraints.

  Optional: -OutFile <path> also writes the transcript (account id is masked).

.EXAMPLE
  pwsh -File infra/scripts/preflight.ps1
  pwsh -File infra/scripts/preflight.ps1 -OutFile preflight-evidence.txt
#>
[CmdletBinding()]
param(
  [string]$PrimaryRegion = 'eu-north-1',
  [string]$EdgeRegion = 'us-east-1',
  [string]$IamUser = 'Mohamed',
  [string]$OutFile
)

$ErrorActionPreference = 'Continue'
$script:lines = New-Object System.Collections.Generic.List[string]
$script:accountId = $null

function Mask([string]$s) {
  if ($script:accountId) { return $s.Replace($script:accountId, '************') }
  return $s
}

function Out-Line([string]$text, [string]$color = 'Gray') {
  $t = Mask $text
  $script:lines.Add($t)
  Write-Host $t -ForegroundColor $color
}

function Invoke-Aws([string[]]$CliArgs) {
  $out = & aws @CliArgs 2>&1 | Out-String
  [pscustomobject]@{ Ok = ($LASTEXITCODE -eq 0); Text = $out.Trim() }
}

function Test-Probe([string]$Label, [string]$Region, [string[]]$CliArgs) {
  $r = Invoke-Aws (@($CliArgs) + @('--region', $Region, '--output', 'json'))
  if ($r.Ok) {
    Out-Line ("  ALLOWED  {0,-12} {1}" -f $Region, $Label) 'Green'
  } else {
    $reason = 'error'
    if ($r.Text -match 'explicit deny in a service control policy') { $reason = 'SCP explicit deny' }
    elseif ($r.Text -match 'AccessDenied|not authorized|UnauthorizedOperation') { $reason = 'access denied' }
    elseif ($r.Text -match 'opt-in|not enabled|InvalidClientTokenId|security token') { $reason = 'region not enabled' }
    else { $reason = ($r.Text -split "`n" | Select-Object -Last 1) }
    Out-Line ("  BLOCKED  {0,-12} {1}  [{2}]" -f $Region, $Label, $reason) 'Red'
  }
}

if (-not (Get-Command aws -ErrorAction SilentlyContinue)) {
  Write-Host 'aws CLI not found in PATH.' -ForegroundColor Red
  exit 1
}

Out-Line '== 1. Active identity and region (read-only) =='
$id = Invoke-Aws @('sts', 'get-caller-identity', '--output', 'json')
if (-not $id.Ok) {
  Out-Line '  Cannot call sts get-caller-identity. Check credentials (aws configure).' 'Red'
  Out-Line $id.Text 'Red'
  exit 1
}
$idObj = $id.Text | ConvertFrom-Json
$script:accountId = $idObj.Account
Out-Line ("  Account : ************{0}" -f $script:accountId.Substring($script:accountId.Length - 4))
Out-Line ("  Arn     : {0}" -f $idObj.Arn)
$cfgRegion = (& aws configure get region 2>$null)
if (-not $cfgRegion) { $cfgRegion = '(not set)' }
Out-Line ("  Default CLI region: {0}" -f $cfgRegion)
if ($cfgRegion -ne $PrimaryRegion) {
  Out-Line ("  WARN: run 'aws configure set region {0}' before terraform." -f $PrimaryRegion) 'Yellow'
}

Out-Line ''
Out-Line ("== 2. Regional service probes in {0} (primary) ==" -f $PrimaryRegion)
$regional = [ordered]@{
  'ec2 describe-vpcs'                  = @('ec2', 'describe-vpcs', '--max-items', '1')
  'ssm describe-patch-baselines'       = @('ssm', 'describe-patch-baselines', '--max-items', '1')
  'ecr describe-repositories'          = @('ecr', 'describe-repositories', '--max-items', '1')
  'ecs list-clusters'                  = @('ecs', 'list-clusters', '--max-items', '1')
  'lambda list-functions'              = @('lambda', 'list-functions', '--max-items', '1')
  'rds describe-db-instances'          = @('rds', 'describe-db-instances', '--max-items', '1')
  'cloudtrail describe-trails'         = @('cloudtrail', 'describe-trails')
  'config describe-config-recorders'   = @('configservice', 'describe-configuration-recorders')
  'kms list-keys'                      = @('kms', 'list-keys', '--max-items', '1')
  'secretsmanager list-secrets'        = @('secretsmanager', 'list-secrets', '--max-items', '1')
  'sns list-topics'                    = @('sns', 'list-topics')
  'logs describe-log-groups'           = @('logs', 'describe-log-groups', '--max-items', '1')
  'cloudwatch describe-alarms'         = @('cloudwatch', 'describe-alarms', '--max-items', '1')
  'events list-rules'                  = @('events', 'list-rules')
  'elbv2 describe-load-balancers'      = @('elbv2', 'describe-load-balancers', '--max-items', '1')
  'acm list-certificates'              = @('acm', 'list-certificates', '--max-items', '1')
  'wafv2 list-web-acls (REGIONAL)'     = @('wafv2', 'list-web-acls', '--scope', 'REGIONAL')
}
foreach ($k in $regional.Keys) { Test-Probe $k $PrimaryRegion $regional[$k] }

Out-Line ''
Out-Line '== 3. Services expected to be BLOCKED by the organization SCP (must stay unused) =='
$blocked = [ordered]@{
  'guardduty list-detectors'           = @('guardduty', 'list-detectors')
  'securityhub describe-hub'           = @('securityhub', 'describe-hub')
  'inspector2 list-account-permissions' = @('inspector2', 'list-account-permissions', '--max-items', '1')
  'accessanalyzer list-analyzers'      = @('accessanalyzer', 'list-analyzers')
}
foreach ($k in $blocked.Keys) { Test-Probe $k $PrimaryRegion $blocked[$k] }

Out-Line ''
Out-Line ("== 4. Edge region {0} (only CloudFront-scoped WAF and logs expected) ==" -f $EdgeRegion)
$edge = [ordered]@{
  'wafv2 list-web-acls (CLOUDFRONT)'   = @('wafv2', 'list-web-acls', '--scope', 'CLOUDFRONT')
  'logs describe-log-groups'           = @('logs', 'describe-log-groups', '--max-items', '1')
  'cloudwatch describe-alarms'         = @('cloudwatch', 'describe-alarms', '--max-items', '1')
  'ec2 describe-vpcs'                  = @('ec2', 'describe-vpcs', '--max-items', '1')
  'sns list-topics'                    = @('sns', 'list-topics')
  'kms list-keys'                      = @('kms', 'list-keys', '--max-items', '1')
}
foreach ($k in $edge.Keys) { Test-Probe $k $EdgeRegion $edge[$k] }

Out-Line ''
Out-Line '== 5. Global services =='
Test-Probe 'iam get-account-summary' $PrimaryRegion @('iam', 'get-account-summary')
Test-Probe 'cloudfront list-distributions' $PrimaryRegion @('cloudfront', 'list-distributions', '--max-items', '1')
Test-Probe 's3api list-buckets' $PrimaryRegion @('s3api', 'list-buckets')

Out-Line ''
Out-Line '== 6. MFA, password policy and budget =='
$sum = Invoke-Aws @('iam', 'get-account-summary', '--output', 'json')
if ($sum.Ok) {
  $m = ($sum.Text | ConvertFrom-Json).SummaryMap
  if ($m.AccountMFAEnabled -eq 1) { Out-Line '  OK    Root MFA is enabled' 'Green' }
  else { Out-Line '  FAIL  Root MFA is OFF (enable it before the demo)' 'Red' }
} else { Out-Line '  UNKNOWN root MFA (iam get-account-summary denied)' 'Yellow' }

$mfa = Invoke-Aws @('iam', 'list-mfa-devices', '--user-name', $IamUser, '--output', 'json')
if ($mfa.Ok) {
  $n = @(($mfa.Text | ConvertFrom-Json).MFADevices).Count
  if ($n -gt 0) { Out-Line ("  OK    IAM user '{0}' has {1} MFA device(s)" -f $IamUser, $n) 'Green' }
  else { Out-Line ("  FAIL  IAM user '{0}' has no MFA device" -f $IamUser) 'Red' }
} else { Out-Line ("  UNKNOWN MFA for user '{0}' (call failed)" -f $IamUser) 'Yellow' }

$pp = Invoke-Aws @('iam', 'get-account-password-policy', '--output', 'json')
if ($pp.Ok) { Out-Line '  INFO  An account password policy already exists (Terraform will overwrite it)' 'Yellow' }
else { Out-Line '  INFO  No account password policy set yet' }

$bud = Invoke-Aws @('budgets', 'describe-budgets', '--account-id', $script:accountId, '--output', 'json')
if ($bud.Ok) {
  $count = @(($bud.Text | ConvertFrom-Json).Budgets).Count
  if ($count -gt 0) { Out-Line ("  OK    {0} budget(s) exist" -f $count) 'Green' }
  else { Out-Line '  WARN  No budget exists yet (Terraform creates one in task I5)' 'Yellow' }
} else { Out-Line '  UNKNOWN budgets (describe-budgets denied or failed)' 'Yellow' }

Out-Line ''
Out-Line 'Preflight finished. Read-only: no resource was created or changed.'

if ($OutFile) {
  $script:lines | Set-Content -Path $OutFile -Encoding UTF8
  Write-Host ("Transcript written to {0}" -f $OutFile)
}

