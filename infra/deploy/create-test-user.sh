#!/usr/bin/env bash
# Post-deploy: create a fictional test user through the public API and write
# its credentials and a fresh access token to OUT_FILE (for the ZAP job).
# Runs on the CI runner, never on the instance. Nothing is printed except
# GitHub ::add-mask:: commands for the generated values.
#
#   BASE_URL=https://dxxxx.cloudfront.net OUT_FILE=/tmp/zap-user.env \
#     infra/deploy/create-test-user.sh
#
# OUT_FILE (mode 0600) receives: ZAP_USER_EMAIL, ZAP_USER_PASSWORD,
# ZAP_USER_TOKEN. The token lives 10 minutes (access token lifetime).
set -euo pipefail
umask 077

: "${BASE_URL:?BASE_URL is required (https://<distribution>.cloudfront.net)}"
: "${OUT_FILE:?OUT_FILE is required}"
BASE_URL="${BASE_URL%/}"
api="${BASE_URL}/api/v1"

suffix="$(head -c 12 /dev/urandom | od -An -tx1 | tr -d ' \n')"
email="zap-${suffix}@example.test"
password="$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')Aa1"

# Mask before the values are used anywhere else.
echo "::add-mask::${password}"
echo "::add-mask::${email}"

body_file="$(mktemp)"
trap 'rm -f "$body_file"' EXIT

status="$(jq -n --arg e "$email" --arg p "$password" '{email:$e,displayName:"ZAP test user",password:$p}' |
  curl -sS -o "$body_file" -w '%{http_code}' --max-time 20 -X POST "${api}/auth/register" \
    -H 'Content-Type: application/json' -H "Origin: ${BASE_URL}" --data @-)"
[[ "$status" == "201" ]] || { echo "register failed: HTTP ${status}" >&2; exit 1; }

status="$(jq -n --arg e "$email" --arg p "$password" '{email:$e,password:$p}' |
  curl -sS -o "$body_file" -w '%{http_code}' --max-time 20 -X POST "${api}/auth/login" \
    -H 'Content-Type: application/json' -H "Origin: ${BASE_URL}" --data @-)"
[[ "$status" == "200" ]] || { echo "login failed: HTTP ${status}" >&2; exit 1; }

token="$(jq -r '.accessToken' "$body_file")"
[[ -n "$token" && "$token" != "null" ]] || { echo "no access token in login response" >&2; exit 1; }
echo "::add-mask::${token}"

{
  echo "ZAP_USER_EMAIL=${email}"
  echo "ZAP_USER_PASSWORD=${password}"
  echo "ZAP_USER_TOKEN=${token}"
} >"$OUT_FILE"
chmod 0600 "$OUT_FILE"
echo "test user created; credentials written to the OUT_FILE (not printed)"
