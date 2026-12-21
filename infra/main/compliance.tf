# Compliance and hygiene: IAM password policy, evidence bucket, SSM patch management.

# ---------------------------------------------------------------- IAM password policy
resource "aws_iam_account_password_policy" "main" {
  minimum_password_length        = 14
  require_lowercase_characters   = true
  require_uppercase_characters   = true
  require_numbers                = true
  require_symbols                = true
  allow_users_to_change_password = true
  password_reuse_prevention      = 24
  max_password_age               = 90
}

# ---------------------------------------------------------------- evidence bucket
# Name is fixed in locals (ecr_oidc.tf) because the deploy role is scoped to it.
resource "aws_s3_bucket" "evidence" {
  bucket        = local.evidence_bucket
  force_destroy = var.force_destroy_buckets
}

resource "aws_s3_bucket_public_access_block" "evidence" {
  bucket                  = aws_s3_bucket.evidence.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "evidence" {
  bucket = aws_s3_bucket.evidence.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_versioning" "evidence" {
  bucket = aws_s3_bucket.evidence.id
  versioning_configuration {
    status = "Enabled"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "evidence" {
  bucket = aws_s3_bucket.evidence.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

data "aws_iam_policy_document" "evidence_bucket" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.evidence.arn, "${aws_s3_bucket.evidence.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "evidence" {
  bucket     = aws_s3_bucket.evidence.id
  policy     = data.aws_iam_policy_document.evidence_bucket.json
  depends_on = [aws_s3_bucket_public_access_block.evidence]
}

# ---------------------------------------------------------------- patch management
resource "aws_ssm_patch_baseline" "al2023" {
  name             = "${local.name}-al2023"
  description      = "Amazon Linux 2023: security and bugfix patches approved after 3 days"
  operating_system = "AMAZON_LINUX_2023"

  approval_rule {
    approve_after_days  = 3
    compliance_level    = "CRITICAL"
    enable_non_security = false

    patch_filter {
      key    = "CLASSIFICATION"
      values = ["Security", "Bugfix"]
    }
    patch_filter {
      key    = "SEVERITY"
      values = ["Critical", "Important"]
    }
  }
}

resource "aws_ssm_default_patch_baseline" "al2023" {
  baseline_id      = aws_ssm_patch_baseline.al2023.id
  operating_system = aws_ssm_patch_baseline.al2023.operating_system
}

# Weekly scan (Sunday 02:00 UTC): produces patch compliance data (evidence) without
# changing the instance. It was daily (rate(1 day), ~17:27 UTC); on 2026-12-21 the scan
# saturated the instance and took staging down for about an hour, so it now runs
# off-hours and only at the cron time (no immediate run when the association changes).
resource "aws_ssm_association" "patch_scan" {
  name                        = "AWS-RunPatchBaseline"
  association_name            = "${local.name}-patch-scan"
  schedule_expression         = "cron(0 2 ? * SUN *)"
  apply_only_at_cron_interval = true

  parameters = {
    Operation = "Scan"
  }

  targets {
    key    = "InstanceIds"
    values = [aws_instance.app.id]
  }

  depends_on = [aws_ssm_default_patch_baseline.al2023]
}

# Weekly install window. NoReboot: a reboot is a deliberate action during the demo.
resource "aws_ssm_maintenance_window" "patch" {
  name                       = "${local.name}-patch"
  description                = "Weekly patch installation"
  schedule                   = "cron(0 3 ? * SUN *)"
  duration                   = 2
  cutoff                     = 1
  allow_unassociated_targets = false
}

resource "aws_ssm_maintenance_window_target" "app" {
  window_id     = aws_ssm_maintenance_window.patch.id
  name          = "app-instance"
  resource_type = "INSTANCE"

  targets {
    key    = "InstanceIds"
    values = [aws_instance.app.id]
  }
}

resource "aws_ssm_maintenance_window_task" "install" {
  window_id       = aws_ssm_maintenance_window.patch.id
  name            = "install-patches"
  task_type       = "RUN_COMMAND"
  task_arn        = "AWS-RunPatchBaseline"
  priority        = 1
  max_concurrency = "1"
  max_errors      = "1"

  targets {
    key    = "WindowTargetIds"
    values = [aws_ssm_maintenance_window_target.app.id]
  }

  task_invocation_parameters {
    run_command_parameters {
      parameter {
        name   = "Operation"
        values = ["Install"]
      }
      parameter {
        name   = "RebootOption"
        values = ["NoReboot"]
      }
    }
  }
}
