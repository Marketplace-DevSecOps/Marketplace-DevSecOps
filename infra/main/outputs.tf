
output "instance_id" {
  description = "EC2 instance id (SSM target)."
  value       = aws_instance.app.id
}

output "instance_public_dns" {
  description = "Public DNS of the instance, used as CloudFront origin."
  value       = aws_instance.app.public_dns
}

output "security_group_id" {
  description = "Security group of the app instance."
  value       = aws_security_group.app.id
}

output "ssm_parameter_prefix" {
  description = "SSM Parameter Store path prefix of the deploy parameters."
  value       = local.ssm_prefix
}

output "kms_key_arn" {
  description = "Customer-managed KMS key protecting the SecureString parameters."
  value       = aws_kms_key.secrets.arn
}

output "app_log_group" {
  description = "CloudWatch Logs group of the application containers."
  value       = aws_cloudwatch_log_group.app.name
}

output "cloudfront_domain_name" {
  description = "CloudFront domain (the public URL is https://<domain>; use it for CORS_ORIGINS)."
  value       = aws_cloudfront_distribution.main.domain_name
}

output "cloudfront_url" {
  description = "Public HTTPS URL of the application."
  value       = "https://${aws_cloudfront_distribution.main.domain_name}"
}

output "cloudfront_distribution_id" {
  description = "Distribution id (cache invalidation, deploy role scope)."
  value       = aws_cloudfront_distribution.main.id
}

output "cloudfront_distribution_arn" {
  description = "Distribution ARN."
  value       = aws_cloudfront_distribution.main.arn
}

output "waf_web_acl_arn" {
  description = "CloudFront WAF web ACL ARN (null when enable_waf is false)."
  value       = one(aws_wafv2_web_acl.cloudfront[*].arn)
}

output "ecr_repository_url" {
  description = "ECR repository URL of the backend image."
  value       = aws_ecr_repository.backend.repository_url
}

output "deploy_role_arn" {
  description = "ARN of the GitHub OIDC deploy role (value of the AWS_DEPLOY_ROLE_ARN repository variable)."
  value       = aws_iam_role.deploy.arn
}

output "deploy_ssm_document" {
  description = "Name of the SSM command document CI runs to deploy."
  value       = aws_ssm_document.deploy.name
}

output "waf_log_group" {
  description = "WAF log group in us-east-1 (null when enable_waf is false)."
  value       = one(aws_cloudwatch_log_group.waf[*].name)
}

output "media_bucket" {
  description = "Private S3 bucket holding product pictures."
  value       = aws_s3_bucket.media.id
}

output "media_public_base_url" {
  description = "Public base URL of product pictures (CloudFront origin; the backend appends /media/<key>)."
  value       = local.cloudfront_url
}

output "media_upload_origin" {
  description = "S3 regional endpoint origin used for browser uploads (CSP connect-src)."
  value       = "https://${aws_s3_bucket.media.bucket_regional_domain_name}"
}
