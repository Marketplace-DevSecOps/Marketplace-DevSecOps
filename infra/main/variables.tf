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