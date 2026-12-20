data "aws_ssm_parameter" "al2023_ami" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-x86_64"
}

# Container logs (awslogs driver); the group is created here so the instance
# role can be scoped to it. 14 days retention.
resource "aws_cloudwatch_log_group" "app" {
  name              = "/${var.project}/${var.environment}/app"
  retention_in_days = 14
}

resource "aws_instance" "app" {
  ami                         = nonsensitive(data.aws_ssm_parameter.al2023_ami.value)
  instance_type               = var.instance_type
  subnet_id                   = aws_subnet.public.id
  vpc_security_group_ids      = [aws_security_group.app.id]
  iam_instance_profile        = aws_iam_instance_profile.instance.name
  associate_public_ip_address = true
  monitoring                  = false # basic monitoring: detailed costs extra
  # No key pair: administration only through SSM Session Manager.

  user_data = templatefile("${path.module}/templates/bootstrap.sh.tftpl", {
    region          = var.region
    project         = var.project
    environment     = var.environment
    ssm_prefix      = local.ssm_prefix
    compose_version = var.compose_version
  })
  user_data_replace_on_change = true

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required" # IMDSv2 only
    http_put_response_hop_limit = 2          # containers must reach IMDS for the role credentials
  }

  root_block_device {
    volume_type           = "gp3"
    volume_size           = var.root_volume_gb
    encrypted             = true
    delete_on_termination = true
  }

  tags = { Name = "${local.name}-app" }

  lifecycle {
    ignore_changes = [ami] # do not replace the instance when a newer AMI is published
  }
}
