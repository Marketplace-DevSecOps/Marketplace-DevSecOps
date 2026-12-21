variable "region" {
  description = "Primary AWS region. The organization SCP only allows eu-north-1 for regional services."
  type        = string
  default     = "eu-north-1"
}

variable "project" {
  description = "Project name used as resource name prefix and tag."
  type        = string
  default     = "marketplace"
}

variable "environment" {
  description = "Environment name (also the SSM parameter path segment)."
  type        = string
  default     = "staging"
}

variable "github_repository" {
  description = "GitHub repository as returned by `gh repo view --json nameWithOwner`. Used in the OIDC trust condition (sub claim)."
  type        = string
  default     = "Marketplace-DevSecOps/Marketplace-DevSecOps"
}

variable "github_repository_immutable" {
  description = "Immutable OIDC subject prefix (without 'repo:') from `gh api repos/<repo>/actions/oidc/customization/sub` (sub_claim_prefix). The repository emits this form in its OIDC tokens."
  type        = string
  default     = "Marketplace-DevSecOps@360858542/Marketplace-DevSecOps@1447000089"
}

variable "alert_email" {
  description = "Email receiving SNS security alarms and budget alerts. The SNS subscription must be confirmed manually."
  type        = string
  default     = ""
}

variable "budget_usd" {
  description = "Monthly AWS Budgets limit in USD (alerts at 50/80/100 percent)."
  type        = number
  default     = 25
}

variable "enable_waf" {
  description = "Create the CloudFront-scoped WAFv2 web ACL (us-east-1). Disable to save cost."
  type        = bool
  default     = true
}
variable "waf_rate_limit" {
  description = "WAF rate-based rule: max requests per IP per 5 minutes before blocking."
  type        = number
  # 2000 blocked the single-IP authenticated ZAP API scan on run 50663252079
  # (runner got 403 after the scan, so the DAST result was invalid). Staging uses
  # 20000 so the scan completes; the rule still stops floods. Accepted staging risk,
  # recorded in docs/aws; production should go back to a low value.
  default = 20000
}

variable "instance_type" {
  description = "EC2 instance type (t3.micro and t4g.micro are offered in eu-north-1; the AMI is x86_64 so keep t3)."
  type        = string
  # t3.small (2 GiB): on t3.micro (1 GiB) the SSM patch scan (dnf) next to PostgreSQL,
  # the backend, the web server and Caddy saturated CPU and memory and froze the
  # instance (incident 2026-12-21 17:21-18:20 UTC, CloudWatch alarm ec2-cpu-high).
  default = "t3.small"
}

variable "root_volume_gb" {
  description = "Root EBS gp3 volume size in GB (encrypted)."
  type        = number
  default     = 20
}

variable "vpc_cidr" {
  description = "CIDR of the dedicated VPC."
  type        = string
  default     = "10.20.0.0/16"
}

variable "compose_version" {
  description = "Docker Compose plugin release installed by the bootstrap script (checksum verified)."
  type        = string
  default     = "v2.32.4"
}

variable "force_destroy_buckets" {
  description = "Allow terraform destroy to empty the audit and evidence buckets. Keep false until the evidence export is done (teardown passes true)."
  type        = bool
  default     = false
}
