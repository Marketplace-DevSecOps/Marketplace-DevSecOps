data "aws_caller_identity" "current" {}
data "aws_partition" "current" {}

locals {
  name       = "${var.project}-${var.environment}"
  account_id = data.aws_caller_identity.current.account_id
  partition  = data.aws_partition.current.partition
  ssm_prefix = "/${var.project}/${var.environment}"
  # ECR repository is created in task I4; the name is fixed here so the
  # instance role can be scoped to it.
  ecr_repository = "${var.project}-backend"
}
