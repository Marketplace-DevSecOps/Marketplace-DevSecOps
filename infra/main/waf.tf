# CloudFront-scoped WAFv2 web ACL. Scope CLOUDFRONT is only valid in us-east-1,
# hence the us_east_1 provider alias (the organization SCP allows wafv2 and
# logs there and nothing else).
locals {
  waf_enabled  = var.enable_waf
  waf_log_name = "aws-waf-logs-${local.name}"
}

resource "aws_wafv2_web_acl" "cloudfront" {
  count    = local.waf_enabled ? 1 : 0
  provider = aws.us_east_1

  name        = "${local.name}-cloudfront"
  description = "Edge protection for the Secure Marketplace CloudFront distribution"
  scope       = "CLOUDFRONT"

  default_action {
    allow {}
  }

  # Per-IP rate limit (requests per 5 minutes). Blocks floods and credential
  # stuffing against /api/auth. The default (2000) is NOT sized for the ZAP scans in
  # deploy-aws.yml: they come from one runner IP and can exceed it. Raise it for the scan
  # window (terraform apply -var waf_rate_limit=...), then restore it; the dast job fails
  # if the runner gets a 403 after a scan.
  rule {
    name     = "rate-limit-per-ip"
    priority = 0

    action {
      block {}
    }

    statement {
      rate_based_statement {
        limit              = var.waf_rate_limit
        aggregate_key_type = "IP"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-rate-limit"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "AWSManagedRulesAmazonIpReputationList"
    priority = 10

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesAmazonIpReputationList"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-ip-reputation"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "AWSManagedRulesCommonRuleSet"
    priority = 20

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesCommonRuleSet"
        vendor_name = "AWS"

        # Request bodies above 8 KB (JSON product payloads with long
        # descriptions) would be blocked; count them instead of blocking.
        rule_action_override {
          name = "SizeRestrictions_BODY"
          action_to_use {
            count {}
          }
        }
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-common"
      sampled_requests_enabled   = true
    }
  }

  rule {
    name     = "AWSManagedRulesKnownBadInputsRuleSet"
    priority = 30

    override_action {
      none {}
    }

    statement {
      managed_rule_group_statement {
        name        = "AWSManagedRulesKnownBadInputsRuleSet"
        vendor_name = "AWS"
      }
    }

    visibility_config {
      cloudwatch_metrics_enabled = true
      metric_name                = "${local.name}-known-bad-inputs"
      sampled_requests_enabled   = true
    }
  }

  visibility_config {
    cloudwatch_metrics_enabled = true
    metric_name                = "${local.name}-cloudfront"
    sampled_requests_enabled   = true
  }
}

# WAF logs: the group name MUST start with aws-waf-logs-.
resource "aws_cloudwatch_log_group" "waf" {
  count    = local.waf_enabled ? 1 : 0
  provider = aws.us_east_1

  name              = local.waf_log_name
  retention_in_days = 14
}

resource "aws_wafv2_web_acl_logging_configuration" "cloudfront" {
  count    = local.waf_enabled ? 1 : 0
  provider = aws.us_east_1

  resource_arn            = aws_wafv2_web_acl.cloudfront[0].arn
  log_destination_configs = [aws_cloudwatch_log_group.waf[0].arn]

  # Never log credentials or session material.
  redacted_fields {
    single_header {
      name = "authorization"
    }
  }
  redacted_fields {
    single_header {
      name = "cookie"
    }
  }
}
