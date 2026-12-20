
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
