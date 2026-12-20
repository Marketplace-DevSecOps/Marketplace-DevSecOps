output "state_bucket_name" {
  description = "Pass this to `terraform init -backend-config=bucket=...` in infra/main."
  value       = aws_s3_bucket.state.id
}

output "state_bucket_region" {
  value = var.region
}