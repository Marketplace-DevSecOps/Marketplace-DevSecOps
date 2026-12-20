# AWS Config: recorder limited to the resource types of this stack, plus managed
# rules supported in eu-north-1 (continuous compliance evidence).

data "aws_iam_policy_document" "config_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["config.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [local.account_id]
    }
  }
}

resource "aws_iam_role" "config" {
  name               = "${local.name}-config"
  assume_role_policy = data.aws_iam_policy_document.config_assume.json
}

resource "aws_iam_role_policy_attachment" "config" {
  role       = aws_iam_role.config.name
  policy_arn = "arn:${local.partition}:iam::aws:policy/service-role/AWS_ConfigRole"
}

data "aws_iam_policy_document" "config_delivery" {
  statement {
    actions   = ["s3:PutObject"]
    resources = ["${aws_s3_bucket.audit.arn}/config/AWSLogs/${local.account_id}/Config/*"]
    condition {
      test     = "StringEquals"
      variable = "s3:x-amz-acl"
      values   = ["bucket-owner-full-control"]
    }
  }
  statement {
    actions   = ["s3:GetBucketAcl"]
    resources = [aws_s3_bucket.audit.arn]
  }
}

resource "aws_iam_role_policy" "config_delivery" {
  name   = "deliver-to-audit-bucket"
  role   = aws_iam_role.config.id
  policy = data.aws_iam_policy_document.config_delivery.json
}

resource "aws_config_configuration_recorder" "main" {
  name     = "${local.name}-recorder"
  role_arn = aws_iam_role.config.arn

  recording_group {
    all_supported                 = false
    include_global_resource_types = false
    resource_types = [
      "AWS::EC2::Instance",
      "AWS::EC2::Volume",
      "AWS::EC2::SecurityGroup",
      "AWS::S3::Bucket",
      "AWS::CloudTrail::Trail",
    ]
  }
}

resource "aws_config_delivery_channel" "main" {
  name           = "${local.name}-channel"
  s3_bucket_name = aws_s3_bucket.audit.id
  s3_key_prefix  = "config"

  snapshot_delivery_properties {
    delivery_frequency = "TwentyFour_Hours"
  }

  depends_on = [aws_config_configuration_recorder.main, aws_s3_bucket_policy.audit]
}

resource "aws_config_configuration_recorder_status" "main" {
  name       = aws_config_configuration_recorder.main.name
  is_enabled = true
  depends_on = [aws_config_delivery_channel.main]
}

locals {
  config_rules = {
    root-account-mfa-enabled  = { identifier = "ROOT_ACCOUNT_MFA_ENABLED", periodic = true }
    iam-user-mfa-enabled      = { identifier = "IAM_USER_MFA_ENABLED", periodic = true }
    s3-public-read-prohibited = { identifier = "S3_BUCKET_PUBLIC_READ_PROHIBITED", periodic = false }
    s3-ssl-requests-only      = { identifier = "S3_BUCKET_SSL_REQUESTS_ONLY", periodic = false }
    ec2-imdsv2-check          = { identifier = "EC2_IMDSV2_CHECK", periodic = false }
    encrypted-volumes         = { identifier = "ENCRYPTED_VOLUMES", periodic = false }
    restricted-ssh            = { identifier = "INCOMING_SSH_DISABLED", periodic = false }
    cloudtrail-enabled        = { identifier = "CLOUD_TRAIL_ENABLED", periodic = true }
  }
}

resource "aws_config_config_rule" "managed" {
  for_each                    = local.config_rules
  name                        = "${local.name}-${each.key}"
  maximum_execution_frequency = each.value.periodic ? "TwentyFour_Hours" : null

  source {
    owner             = "AWS"
    source_identifier = each.value.identifier
  }

  depends_on = [aws_config_configuration_recorder_status.main]
}
