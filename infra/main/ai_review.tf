# AI-augmented pipeline step (task B1): role assumed by the pull-request workflow
# to call Amazon Bedrock (Converse API). It can do nothing else.

locals {
  # System-defined EU cross-region inference profiles (Converse API, eu-north-1).
  # Region lists come from `aws bedrock get-inference-profile`.
  ai_review_profiles = {
    "eu.anthropic.claude-haiku-4-5-20251001-v1:0" = {
      model   = "anthropic.claude-haiku-4-5-20251001-v1:0"
      regions = ["eu-central-1", "eu-north-1", "eu-south-1", "eu-south-2", "eu-west-1", "eu-west-3"]
    }
    # Fallback model.
    "eu.amazon.nova-lite-v1:0" = {
      model   = "amazon.nova-lite-v1:0"
      regions = ["eu-central-1", "eu-north-1", "eu-west-1", "eu-west-3"]
    }
  }

  ai_review_profile_arns = [
    for id, _ in local.ai_review_profiles :
    "arn:aws:bedrock:${var.region}:${local.account_id}:inference-profile/${id}"
  ]

  ai_review_model_arns = flatten([
    for id, p in local.ai_review_profiles : [
      for r in p.regions : "arn:aws:bedrock:${r}::foundation-model/${p.model}"
    ]
  ])
}

data "aws_iam_policy_document" "ai_review_assume" {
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
    # Exact match: pull_request events of this repository only (plain and immutable subject).
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values = [
        "repo:${var.github_repository}:pull_request",
        "repo:${var.github_repository_immutable}:pull_request",
      ]
    }
  }
}

resource "aws_iam_role" "ai_review" {
  name                 = "marketplace-ai-review"
  description          = "Assumed by GitHub Actions (OIDC, pull_request only) to call Amazon Bedrock for the AI security review."
  assume_role_policy   = data.aws_iam_policy_document.ai_review_assume.json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "ai_review" {
  # Converse and ConverseStream are authorised by bedrock:InvokeModel and
  # bedrock:InvokeModelWithResponseStream. Only the non-streaming action is needed.
  statement {
    sid       = "InvokeEuInferenceProfiles"
    actions   = ["bedrock:InvokeModel"]
    resources = local.ai_review_profile_arns
  }

  # Cross-region profiles also need the underlying foundation models, but only when
  # reached through one of the profiles above.
  statement {
    sid       = "InvokeFoundationModelsViaProfiles"
    actions   = ["bedrock:InvokeModel"]
    resources = local.ai_review_model_arns
    condition {
      test     = "ArnLike"
      variable = "bedrock:InferenceProfileArn"
      values   = local.ai_review_profile_arns
    }
  }
}

resource "aws_iam_role_policy" "ai_review" {
  name   = "bedrock-invoke"
  role   = aws_iam_role.ai_review.id
  policy = data.aws_iam_policy_document.ai_review.json
}

output "ai_review_role_arn" {
  description = "ARN of the GitHub OIDC AI review role (value of the AWS_AI_REVIEW_ROLE_ARN repository variable)."
  value       = aws_iam_role.ai_review.arn
}
