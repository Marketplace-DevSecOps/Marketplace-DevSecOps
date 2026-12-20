# Operational monitoring: EC2 alarms, backend 401/429 log filters, VPC flow logs,
# budget and dashboard. CloudFront/WAF metrics live in us-east-1 where SNS is
# blocked: they are shown on the dashboard only (no alarm action possible).

# ---------------------------------------------------------------- EC2 alarms
resource "aws_cloudwatch_metric_alarm" "ec2_status" {
  alarm_name          = "${local.name}-ec2-status-check-failed"
  alarm_description   = "EC2 instance or system status check failed"
  namespace           = "AWS/EC2"
  metric_name         = "StatusCheckFailed"
  dimensions          = { InstanceId = aws_instance.app.id }
  statistic           = "Maximum"
  period              = 60
  evaluation_periods  = 2
  threshold           = 1
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "missing"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}

resource "aws_cloudwatch_metric_alarm" "ec2_cpu" {
  alarm_name          = "${local.name}-ec2-cpu-high"
  alarm_description   = "EC2 CPU above 80 percent for 10 minutes"
  namespace           = "AWS/EC2"
  metric_name         = "CPUUtilization"
  dimensions          = { InstanceId = aws_instance.app.id }
  statistic           = "Average"
  period              = 300
  evaluation_periods  = 2
  threshold           = 80
  comparison_operator = "GreaterThanThreshold"
  treat_missing_data  = "missing"
  alarm_actions       = [aws_sns_topic.alerts.arn]
}

# ---------------------------------------------------------------- backend log filters (pino-http JSON)
locals {
  app_filters = {
    http-401-invalid-credentials = {
      description = "Repeated 401 responses (credential stuffing / brute force, audit RISK-01)"
      pattern     = "{ $.res.statusCode = 401 }"
      threshold   = 10
    }
    http-429-rate-limited = {
      description = "Repeated 429 responses (abuse quotas being hit)"
      pattern     = "{ $.res.statusCode = 429 }"
      threshold   = 20
    }
  }
}

resource "aws_cloudwatch_log_metric_filter" "app" {
  for_each       = local.app_filters
  name           = "${local.name}-${each.key}"
  log_group_name = aws_cloudwatch_log_group.app.name
  pattern        = each.value.pattern

  metric_transformation {
    name      = each.key
    namespace = "${var.project}/App"
    value     = "1"
  }
}

resource "aws_cloudwatch_metric_alarm" "app" {
  for_each            = local.app_filters
  alarm_name          = "${local.name}-app-${each.key}"
  alarm_description   = each.value.description
  namespace           = "${var.project}/App"
  metric_name         = each.key
  statistic           = "Sum"
  period              = 300
  evaluation_periods  = 1
  threshold           = each.value.threshold
  comparison_operator = "GreaterThanOrEqualToThreshold"
  treat_missing_data  = "notBreaching"
  alarm_actions       = [aws_sns_topic.alerts.arn]

  depends_on = [aws_cloudwatch_log_metric_filter.app]
}

# ---------------------------------------------------------------- VPC flow logs
resource "aws_cloudwatch_log_group" "flow" {
  name              = "/${var.project}/${var.environment}/vpc-flow"
  retention_in_days = 7
}

data "aws_iam_policy_document" "flow_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["vpc-flow-logs.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account_id]
    }
  }
}

data "aws_iam_policy_document" "flow_logs" {
  statement {
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents", "logs:DescribeLogStreams"]
    resources = ["${aws_cloudwatch_log_group.flow.arn}:*"]
  }
}

resource "aws_iam_role" "flow" {
  name               = "${local.name}-vpc-flow-logs"
  assume_role_policy = data.aws_iam_policy_document.flow_assume.json
}

resource "aws_iam_role_policy" "flow" {
  name   = "write-flow-log-group"
  role   = aws_iam_role.flow.id
  policy = data.aws_iam_policy_document.flow_logs.json
}

resource "aws_flow_log" "vpc" {
  vpc_id               = aws_vpc.main.id
  traffic_type         = "ALL"
  log_destination_type = "cloud-watch-logs"
  log_destination      = aws_cloudwatch_log_group.flow.arn
  iam_role_arn         = aws_iam_role.flow.arn
}

# ---------------------------------------------------------------- budget
resource "aws_budgets_budget" "monthly" {
  name         = "${local.name}-monthly"
  budget_type  = "COST"
  limit_amount = tostring(var.budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  dynamic "notification" {
    for_each = var.alert_email == "" ? [] : [50, 80, 100]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.alert_email]
    }
  }
}

# ---------------------------------------------------------------- dashboard
resource "aws_cloudwatch_dashboard" "main" {
  dashboard_name = "${local.name}-overview"
  dashboard_body = jsonencode({
    widgets = [
      {
        type = "metric", x = 0, y = 0, width = 12, height = 6
        properties = {
          title  = "EC2 CPU and status checks"
          region = var.region
          view   = "timeSeries"
          metrics = [
            ["AWS/EC2", "CPUUtilization", "InstanceId", aws_instance.app.id],
            ["AWS/EC2", "StatusCheckFailed", "InstanceId", aws_instance.app.id, { yAxis = "right" }],
          ]
        }
      },
      {
        type = "metric", x = 12, y = 0, width = 12, height = 6
        properties = {
          title  = "Backend 401 / 429 responses"
          region = var.region
          view   = "timeSeries"
          stat   = "Sum"
          metrics = [
            ["${var.project}/App", "http-401-invalid-credentials"],
            ["${var.project}/App", "http-429-rate-limited"],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 6, width = 12, height = 6
        properties = {
          title   = "CIS security events (CloudTrail)"
          region  = var.region
          view    = "timeSeries"
          stat    = "Sum"
          metrics = [for k, _ in local.cis_filters : ["${var.project}/CIS", k]]
        }
      },
      {
        type = "metric", x = 12, y = 6, width = 12, height = 6
        properties = {
          title  = "CloudFront requests and 5xx rate (us-east-1)"
          region = "us-east-1"
          view   = "timeSeries"
          metrics = [
            ["AWS/CloudFront", "Requests", "DistributionId", aws_cloudfront_distribution.main.id, "Region", "Global"],
            ["AWS/CloudFront", "5xxErrorRate", "DistributionId", aws_cloudfront_distribution.main.id, "Region", "Global", { yAxis = "right" }],
          ]
        }
      },
      {
        type = "metric", x = 0, y = 12, width = 12, height = 6
        properties = {
          title  = "WAF allowed vs blocked requests (us-east-1)"
          region = "us-east-1"
          view   = "timeSeries"
          stat   = "Sum"
          metrics = [
            ["AWS/WAFV2", "AllowedRequests", "WebACL", "${local.name}-cloudfront", "Rule", "ALL", "Region", "Global"],
            ["AWS/WAFV2", "BlockedRequests", "WebACL", "${local.name}-cloudfront", "Rule", "ALL", "Region", "Global"],
          ]
        }
      },
      {
        type = "alarm", x = 12, y = 12, width = 12, height = 6
        properties = {
          title = "Alarm status"
          alarms = concat(
            [aws_cloudwatch_metric_alarm.ec2_status.arn, aws_cloudwatch_metric_alarm.ec2_cpu.arn],
            [for a in aws_cloudwatch_metric_alarm.app : a.arn],
            [for a in aws_cloudwatch_metric_alarm.cis : a.arn],
          )
        }
      },
    ]
  })
}
