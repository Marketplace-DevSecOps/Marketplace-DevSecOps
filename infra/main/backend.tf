# Remote state in the S3 bucket created by infra/bootstrap.
# The bucket name contains the account id, so it is passed at init time:
#   terraform init -backend-config="bucket=<state_bucket_name output of bootstrap>"
# Native S3 locking (use_lockfile) needs no DynamoDB table.
terraform {
  backend "s3" {
    key          = "marketplace/main/terraform.tfstate"
    region       = "eu-north-1"
    encrypt      = true
    use_lockfile = true
  }
}