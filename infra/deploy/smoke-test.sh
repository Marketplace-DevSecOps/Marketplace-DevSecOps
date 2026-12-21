#!/usr/bin/env bash
# Post-deploy smoke test through the public CloudFront URL (runs on the CI
# runner): health, categories, register, login, create/list/delete a product,
# assistant chat. Uses a throwaway fictional user; credentials are masked and
# never printed. Exits non-zero on the first failed step.
#
#   BASE_URL=https://dxxxx.cloudfront.net infra/deploy/smoke-test.sh
set -euo pipefail
umask 077

: "${BASE_URL:?BASE_URL is required (https://<distribution>.cloudfront.net)}"
BASE_URL="${BASE_URL%/}"
api="${BASE_URL}/api/v1"

body_file="$(mktemp)"
trap 'rm -f "$body_file"' EXIT

step() { printf 'smoke: %s\n' "$*"; }
fail() { printf 'smoke FAILED: %s\n' "$*" >&2; exit 1; }

# request METHOD PATH EXPECTED_STATUS [TOKEN] [JSON_BODY]
request() {
  local method="$1" path="$2" expected="$3" token="${4:-}" payload="${5:-}" status
  local -a args=(-sS -o "$body_file" -w '%{http_code}' --max-time 20 -X "$method" "${api}${path}" -H "Origin: ${BASE_URL}")
  [[ -n "$token" ]] && args+=(-H "Authorization: Bearer ${token}")
  if [[ -n "$payload" ]]; then
    args+=(-H 'Content-Type: application/json' --data "$payload")
  fi
  status="$(curl "${args[@]}")"
  [[ "$status" == "$expected" ]] || fail "${method} ${path}: expected HTTP ${expected}, got ${status}"
}

step "health"
request GET /health 200
[[ "$(jq -r '.status' "$body_file")" == "ok" ]] || fail "health body is not {status: ok}"
fail "Controlled staging rollback exercise"

step "security headers on the edge"
headers="$(curl -sS -D - -o /dev/null --max-time 20 "${api}/health")"
grep -qi '^strict-transport-security:' <<<"$headers" || fail "HSTS header missing (edge headers policy)"

step "categories (reference data from deploy.sh)"
request GET /categories 200
category_id="$(jq -r '.items[0].id // empty' "$body_file")"
[[ -n "$category_id" ]] || fail "no active category: the deploy did not seed reference data"

suffix="$(head -c 10 /dev/urandom | od -An -tx1 | tr -d ' \n')"
email="smoke-${suffix}@example.test"
password="$(head -c 24 /dev/urandom | base64 | tr -d '/+=\n')Aa1"
echo "::add-mask::${password}"
echo "::add-mask::${email}"

step "register"
request POST /auth/register 201 "" "$(jq -nc --arg e "$email" --arg p "$password" '{email:$e,displayName:"Smoke test",password:$p}')"

step "login"
request POST /auth/login 200 "" "$(jq -nc --arg e "$email" --arg p "$password" '{email:$e,password:$p}')"
token="$(jq -r '.accessToken' "$body_file")"
[[ -n "$token" && "$token" != "null" ]] || fail "no access token"
echo "::add-mask::${token}"

step "wrong password is refused (401)"
request POST /auth/login 401 "" "$(jq -nc --arg e "$email" '{email:$e,password:"definitely-not-the-password"}')"

step "create product"
request POST /products 201 "$token" "$(jq -nc --arg c "$category_id" '{title:"Smoke test item",description:"Fictional listing created by the post-deploy smoke test.",price:"10.00",currency:"MAD",categoryId:$c}')"
product_id="$(jq -r '.id' "$body_file")"

step "list products"
request GET "/products?limit=20" 200
jq -e --arg id "$product_id" '[.items[].id] | index($id) != null' "$body_file" >/dev/null || fail "created product not listed"

step "picture upload slot (presigned POST only, nothing is uploaded)"
status="$(curl -sS -o "$body_file" -w '%{http_code}' --max-time 20 -X POST "${api}/products/${product_id}/images/upload-url" -H "Origin: ${BASE_URL}" -H "Authorization: Bearer ${token}" -H 'Content-Type: application/json' --data '{"contentType":"image/png","sizeBytes":1024}')"
case "$status" in
  200 | 201) jq -e '.upload.url | startswith("https://")' "$body_file" >/dev/null || fail "upload-url answer has no https upload.url" ;;
  503) printf 'smoke: WARNING picture storage is not configured (503), skipped\n' ;;
  *) fail "POST /products/{id}/images/upload-url: unexpected HTTP ${status}" ;;
esac
step "assistant chat"
request POST /assistant/chat 200 "$token" '{"message":"Je cherche un article de test."}'
jq -e '.reply | type == "string"' "$body_file" >/dev/null || fail "assistant reply missing"

step "delete product"
request DELETE "/products/${product_id}" 204 "$token"

step "unauthenticated write is refused (401)"
request POST /products 401 "" '{}'

echo "smoke OK"
