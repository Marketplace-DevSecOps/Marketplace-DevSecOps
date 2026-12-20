# Product pictures: private bucket, served only through CloudFront (OAC).
# Encryption: SSE-S3 (AES256). SSE-KMS would need a kms:Decrypt grant for
# cloudfront.amazonaws.com on the CMK; SSE-S3 keeps the OAC path simple and
# the objects are public product images (see .agents/tasks/images-decisions.md).
locals {
  media_bucket   = "${local.name}-media-${local.account_id}-${var.region}"
  cloudfront_url = "https://${aws_cloudfront_distribution.main.domain_name}"
}

resource "aws_s3_bucket" "media" {
  bucket        = local.media_bucket
  force_destroy = var.force_destroy_buckets
  tags          = { Name = local.media_bucket }
}

resource "aws_s3_bucket_public_access_block" "media" {
  bucket                  = aws_s3_bucket.media.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    object_ownership = "BucketOwnerEnforced"
  }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  rule {
    id     = "expire-uploads"
    status = "Enabled"
    filter {
      prefix = "uploads/"
    }
    expiration {
      days = 1
    }
  }
  rule {
    id     = "abort-incomplete-uploads"
    status = "Enabled"
    filter {}
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

resource "aws_s3_bucket_cors_configuration" "media" {
  bucket = aws_s3_bucket.media.id
  cors_rule {
    allowed_methods = ["POST"]
    allowed_origins = [local.cloudfront_url, "http://localhost:5173"]
    allowed_headers = ["*"]
    max_age_seconds = 3000
  }
}

resource "aws_cloudfront_origin_access_control" "media" {
  name                              = "${local.name}-media-oac"
  description                       = "OAC for the media bucket"
  origin_access_control_origin_type = "s3"
  signing_behavior                  = "always"
  signing_protocol                  = "sigv4"
}

data "aws_iam_policy_document" "media_bucket" {
  statement {
    sid       = "DenyInsecureTransport"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [aws_s3_bucket.media.arn, "${aws_s3_bucket.media.arn}/*"]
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
  statement {
    sid       = "AllowCloudFrontReadMedia"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.media.arn}/media/*"]
    principals {
      type        = "Service"
      identifiers = ["cloudfront.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "AWS:SourceArn"
      values   = [aws_cloudfront_distribution.main.arn]
    }
  }
}

resource "aws_s3_bucket_policy" "media" {
  bucket     = aws_s3_bucket.media.id
  policy     = data.aws_iam_policy_document.media_bucket.json
  depends_on = [aws_s3_bucket_public_access_block.media]
}

data "aws_iam_policy_document" "instance_media" {
  statement {
    sid       = "MediaUploads"
    actions   = ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.media.arn}/uploads/*"]
  }
  statement {
    sid       = "MediaPublish"
    actions   = ["s3:PutObject", "s3:DeleteObject"]
    resources = ["${aws_s3_bucket.media.arn}/media/*"]
  }
}

resource "aws_iam_role_policy" "instance_media" {
  name   = "${local.name}-instance-media"
  role   = aws_iam_role.instance.id
  policy = data.aws_iam_policy_document.instance_media.json
}

# Non-secret values read by deploy.sh (kept out of user_data: no instance replacement).
locals {
  media_parameters = {
    MEDIA_BUCKET          = aws_s3_bucket.media.id
    MEDIA_PUBLIC_BASE_URL = "${local.cloudfront_url}/media"
    MEDIA_UPLOAD_ORIGIN   = "https://${aws_s3_bucket.media.bucket_regional_domain_name}"
  }
}

resource "aws_ssm_parameter" "media" {
  for_each    = local.media_parameters
  name        = "${local.ssm_prefix}/${each.key}"
  description = "Media storage setting (non-secret)"
  type        = "String"
  value       = each.value
}
