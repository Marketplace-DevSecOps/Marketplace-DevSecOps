# Primary region: everything regional lives in eu-north-1.
provider "aws" {
  region = var.region

  default_tags {
    tags = local.default_tags
  }
}

# us-east-1 is used ONLY for the CloudFront-scoped WAFv2 web ACL and its
# aws-waf-logs-* CloudWatch log group (organization SCP blocks the rest).
provider "aws" {
  alias  = "us_east_1"
  region = "us-east-1"

  default_tags {
    tags = local.default_tags
  }
}

locals {
  default_tags = {
    Project     = var.project
    Environment = var.environment
    ManagedBy   = "terraform"
    Repository  = var.github_repository
    Lifecycle   = "temporary-demo"
  }
}