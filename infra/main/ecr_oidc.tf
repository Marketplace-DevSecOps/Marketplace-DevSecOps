# Private registry, GitHub OIDC federation and the CI deploy role (task I4).

# ---------------------------------------------------------------- ECR
resource "aws_ecr_repository" "backend" {
  name                 = local.ecr_repository
  image_tag_mutability = "IMMUTABLE" # a tag (git sha) can never be overwritten
  force_delete         = true        # teardown: delete the repo even if images remain

  image_scanning_configuration {
    scan_on_push = true
  }

  encryption_configuration {
    encryption_type = "KMS" # AWS-managed aws/ecr key (no extra key policy or monthly key fee)
  }

  tags = { Name = "${local.name}-backend" }
}

resource "aws_ecr_lifecycle_policy" "backend" {
  repository = aws_ecr_repository.backend.name

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "Keep the last 10 images"
      selection = {
        tagStatus   = "any"
        countType   = "imageCountMoreThan"
        countNumber = 10
      }
      action = { type = "expire" }
    }]
  })
}

# ---------------------------------------------------------------- Deploy command document
# CI may only run this document, never AWS-RunShellScript. The only input is
# the image tag, restricted by a strict pattern (no shell metacharacters).
# Step 1 writes the deploy bundle (infra/deploy/*, task I6) into
# /opt/marketplace from the document itself, so the instance needs no access
# to GitHub or S3 and the scripts it runs are exactly the reviewed ones
# (changing them requires a `terraform apply`). Step 2 runs deploy.sh.
locals {
  deploy_bundle_files = {
    "deploy.sh"              = "0750"
    "docker-compose.aws.yml" = "0640"
    "Caddyfile.web"          = "0644"
    "Caddyfile.api"          = "0644"
  }
  # CRLF checkouts (Windows) are normalised to LF before encoding.
  deploy_stage_commands = concat(
    ["set -eu", "install -d -m 0750 /opt/marketplace"],
    [
      for name, mode in local.deploy_bundle_files :
      "echo '${base64encode(replace(file("${path.module}/../deploy/${name}"), "\r\n", "\n"))}' | base64 -d > /opt/marketplace/${name} && chmod ${mode} /opt/marketplace/${name}"
    ],
  )
}

resource "aws_ssm_document" "deploy" {
  name            = "${local.name}-deploy"
  document_type   = "Command"
  document_format = "JSON"
  content = jsonencode({
    schemaVersion = "2.2"
    description   = "Deploy a backend image tag on the ${local.name} instance (stages infra/deploy/* then runs /opt/marketplace/deploy.sh)."
    parameters = {
      ImageTag = {
        type           = "String"
        description    = "ECR image tag (git sha), or the reserved words rollback and status."
        allowedPattern = "^[A-Za-z0-9_.-]{1,128}$"
      }
    }
    mainSteps = [
      {
        action = "aws:runShellScript"
        name   = "stageBundle"
        inputs = {
          timeoutSeconds = "120"
          runCommand     = local.deploy_stage_commands
        }
      },
      {
        action = "aws:runShellScript"
        name   = "deploy"
        inputs = {
          timeoutSeconds = "900"
          runCommand     = ["/opt/marketplace/deploy.sh \"{{ ImageTag }}\""]
        }
      },
    ]
  })
  tags = { Name = "${local.name}-deploy" }
}

# Non-secret value read by deploy.sh: the public URL is the only allowed CORS
# origin of the backend (CloudFront is created after the instance, so the
# value cannot be passed through user_data).
resource "aws_ssm_parameter" "public_url" {
  name        = "${local.ssm_prefix}/PUBLIC_URL"
  description = "Public HTTPS URL of the application (CORS_ORIGINS, web API_ORIGIN)."
  type        = "String"
  value       = "https://${aws_cloudfront_distribution.main.domain_name}"
}

# ---------------------------------------------------------------- GitHub OIDC
resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
  # No thumbprint_list: AWS validates the GitHub IdP with its trusted CA store.
}

data "aws_iam_policy_document" "deploy_assume" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Exact match (StringEquals, no wildcard): only the staging branch of this repository.
    # The repository uses GitHub's immutable OIDC subject, which embeds the owner
    # and repository numeric IDs (repo:<owner>@<id>/<repo>@<id>:...). Both forms are
    # accepted so a rename cannot hijack the trust; neither matches another branch.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values = [
        "repo:${var.github_repository}:ref:refs/heads/staging",
        "repo:${var.github_repository_immutable}:ref:refs/heads/staging",
      ]
    }
  }
}

resource "aws_iam_role" "deploy" {
  name                 = "marketplace-deploy"
  description          = "Assumed by GitHub Actions (OIDC, staging branch only) to push the image and trigger the deploy."
  assume_role_policy   = data.aws_iam_policy_document.deploy_assume.json
  max_session_duration = 3600
}

locals {
  # Created in task I5; the name is fixed here so the role can be scoped to it.
  evidence_bucket = "${local.name}-evidence-${local.account_id}-${var.region}"
}

data "aws_iam_policy_document" "deploy" {
  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"] # no resource-level permissions for this action
  }

  statement {
    sid = "EcrPushOwnRepository"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:InitiateLayerUpload",
      "ecr:UploadLayerPart",
      "ecr:CompleteLayerUpload",
      "ecr:PutImage",
      "ecr:BatchGetImage",
      "ecr:GetDownloadUrlForLayer",
      "ecr:DescribeImages",
      "ecr:DescribeImageScanFindings",
    ]
    resources = [aws_ecr_repository.backend.arn]
  }

  statement {
    sid     = "SsmSendDeployCommand"
    actions = ["ssm:SendCommand"]
    resources = [
      "arn:${local.partition}:ec2:${var.region}:${local.account_id}:instance/${aws_instance.app.id}",
      "arn:${local.partition}:ssm:${var.region}:${local.account_id}:document/${aws_ssm_document.deploy.name}",
    ]
  }

  statement {
    sid       = "SsmReadCommandResult"
    actions   = ["ssm:GetCommandInvocation", "ssm:ListCommandInvocations"]
    resources = ["*"] # no resource-level permissions for these actions
  }

  # Non-secret deploy parameters only: the role has no kms:Decrypt, so the
  # SecureString secrets stay unreadable for CI.
  statement {
    sid     = "ReadDeployParameters"
    actions = ["ssm:GetParameter", "ssm:GetParameters", "ssm:GetParametersByPath"]
    resources = [
      "arn:${local.partition}:ssm:${var.region}:${local.account_id}:parameter${local.ssm_prefix}",
      "arn:${local.partition}:ssm:${var.region}:${local.account_id}:parameter${local.ssm_prefix}/*",
    ]
  }

  statement {
    sid       = "UploadEvidence"
    actions   = ["s3:PutObject"]
    resources = ["arn:${local.partition}:s3:::${local.evidence_bucket}/*"]
  }

  statement {
    sid       = "InvalidateCache"
    actions   = ["cloudfront:CreateInvalidation"]
    resources = [aws_cloudfront_distribution.main.arn]
  }
}

resource "aws_iam_role_policy" "deploy" {
  name   = "${local.name}-deploy"
  role   = aws_iam_role.deploy.id
  policy = data.aws_iam_policy_document.deploy.json
}
