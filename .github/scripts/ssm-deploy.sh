#!/usr/bin/env bash
# Run the staging deploy SSM document with one ImageTag and wait for the result.
# Prints the command output (stdout then stderr). Exit code 0 only when the
# command status is Success. Used by .github/workflows/deploy-aws.yml.
#
#   INSTANCE_ID=i-... SSM_DOCUMENT=marketplace-staging-deploy \
#     .github/scripts/ssm-deploy.sh <git-sha | status | rollback>
#
# The AWS credentials come from the OIDC step (environment). The deploy role
# may only run this one document on this one instance.
set -euo pipefail

: "${INSTANCE_ID:?INSTANCE_ID is required}"
: "${SSM_DOCUMENT:?SSM_DOCUMENT is required}"
tag="${1:?image tag (or status / rollback) is required}"
[[ "$tag" =~ ^[A-Za-z0-9_.-]{1,128}$ ]] || { echo "invalid image tag" >&2; exit 2; }

command_id="$(aws ssm send-command \
  --document-name "$SSM_DOCUMENT" \
  --instance-ids "$INSTANCE_ID" \
  --parameters "ImageTag=${tag}" \
  --comment "GitHub Actions run ${GITHUB_RUN_ID:-local}: ${tag}" \
  --timeout-seconds 1200 \
  --query 'Command.CommandId' --output text)"
echo "ssm command ${command_id} sent (tag: ${tag})" >&2

status=""
for _ in $(seq 1 240); do
  sleep 5
  # The invocation can be briefly unknown right after send-command.
  status="$(aws ssm get-command-invocation --command-id "$command_id" --instance-id "$INSTANCE_ID" \
    --query 'Status' --output text 2>/dev/null || echo Pending)"
  case "$status" in
    Pending | InProgress | Delayed) ;;
    *) break ;;
  esac
done

aws ssm get-command-invocation --command-id "$command_id" --instance-id "$INSTANCE_ID" \
  --query '[StandardOutputContent, StandardErrorContent]' --output text || true
echo "ssm command status: ${status}" >&2
[[ "$status" == "Success" ]]
