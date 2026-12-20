#!/bin/bash
# Deploy script run on the instance by the SSM document <name>-deploy
# (infra/main/ecr_oidc.tf). The document first writes the bundle files into
# /opt/marketplace, then calls: /opt/marketplace/deploy.sh "<ImageTag>".
#
#   <git-sha>  deploy that tag: backend:<tag>, migrate-<tag> (required),
#              web-<tag> (optional; without it the API-only proxy is used)
#   rollback   redeploy the previously deployed tag (no migration)
#   status     print the current and previous tags and exit
#
# Migrations are forward-only: a rollback never reverts the schema, so
# migrations must stay backward compatible with the previous image.
# No secret is ever echoed; runtime.env is root-only (0600).
set -euo pipefail
umask 077
export HOME=/root
export DOCKER_CONFIG=/opt/marketplace/.docker
export PATH="/usr/local/bin:/usr/bin:/bin"

DIR=/opt/marketplace
STATE="$DIR/state"
RUNTIME_ENV="$DIR/runtime.env"
COMPOSE_FILE="$DIR/docker-compose.aws.yml"
HEALTH_URL="http://127.0.0.1/api/v1/health"

log() { printf '[deploy %s] %s\n' "$(date -u +%H:%M:%S)" "$*" >&2; }
die() { log "ERROR: $*"; exit 1; }

mkdir -p "$STATE" "$DOCKER_CONFIG"
# shellcheck disable=SC1091
. "$DIR/instance.env" # AWS_REGION, SSM_PREFIX, PROJECT, ENVIRONMENT (no secrets)

arg="${1:-}"
[[ "$arg" =~ ^[A-Za-z0-9_.-]{1,128}$ ]] || die "invalid image tag"
current="$(cat "$STATE/current_tag" 2>/dev/null || true)"
previous="$(cat "$STATE/previous_tag" 2>/dev/null || true)"

if [[ "$arg" == "status" ]]; then
  echo "current=${current:-none}"
  echo "previous=${previous:-none}"
  exit 0
fi

exec 9>"$STATE/deploy.lock"
flock -n 9 || die "another deployment is running"

migrate=1
if [[ "$arg" == "rollback" ]]; then
  [[ -n "$previous" ]] || die "no previous tag recorded"
  tag="$previous"
  migrate=0
else
  tag="$arg"
fi

account="$(aws sts get-caller-identity --query Account --output text)"
registry="${account}.dkr.ecr.${AWS_REGION}.amazonaws.com"
repository="${registry}/${PROJECT}-backend"

param() { # name [optional]
  local value
  if value="$(aws ssm get-parameter --region "$AWS_REGION" --with-decryption \
    --name "${SSM_PREFIX}/$1" --query Parameter.Value --output text 2>/dev/null)"; then
    printf '%s' "$value"
  elif [[ "${2:-}" == "optional" ]]; then
    printf ''
  else
    die "missing SSM parameter ${SSM_PREFIX}/$1"
  fi
}

PROFILE_ARGS=()
compose() {
  docker compose "${PROFILE_ARGS[@]}" --env-file "$RUNTIME_ENV" -f "$COMPOSE_FILE" "$@"
}

render_env() { # image tag, with_web (0|1)
  local image_tag="$1" with_web="$2"
  local owner_pw app_pw jwt gemini media_bucket media_base media_upload public_url web_image="" caddyfile="Caddyfile.api" mode="mock"
  owner_pw="$(param DB_OWNER_PASSWORD)" || return 1
  app_pw="$(param DB_APP_PASSWORD)" || return 1
  jwt="$(param JWT_ACCESS_SECRET)" || return 1
  public_url="$(param PUBLIC_URL)" || return 1
  gemini="$(param GEMINI_API_KEY optional)" || return 1
  [[ -n "$gemini" ]] && mode="provider"
  media_bucket="$(param MEDIA_BUCKET optional)" || return 1
  media_base="$(param MEDIA_PUBLIC_BASE_URL optional)" || return 1
  media_upload="$(param MEDIA_UPLOAD_ORIGIN optional)" || return 1
  # Both are needed to enable pictures; otherwise the backend runs without them.
  if [[ -z "$media_bucket" || -z "$media_base" ]]; then media_bucket=""; media_base=""; fi
  PROFILE_ARGS=()
  if [[ "$with_web" == "1" ]]; then
    web_image="${repository}:web-${image_tag}"
    caddyfile="Caddyfile.web"
    PROFILE_ARGS=(--profile web)
  fi
  {
    echo "AWS_REGION=${AWS_REGION}"
    echo "LOG_GROUP=${SSM_PREFIX}/app"
    echo "BACKEND_IMAGE=${repository}:${image_tag}"
    echo "MIGRATE_IMAGE=${repository}:migrate-${image_tag}"
    echo "WEB_IMAGE=${web_image}"
    echo "CADDYFILE=${caddyfile}"
    echo "PUBLIC_URL=${public_url}"
    echo "ASSISTANT_MODE=${mode}"
    echo "GEMINI_API_KEY=${gemini}"
    echo "MEDIA_BUCKET=${media_bucket}"
    echo "MEDIA_PUBLIC_BASE_URL=${media_base}"
    echo "MEDIA_UPLOAD_ORIGIN=${media_upload}"
    echo "DB_OWNER_PASSWORD=${owner_pw}"
    echo "JWT_ACCESS_SECRET=${jwt}"
    echo "APP_DATABASE_URL=postgresql://marketplace_app:${app_pw}@db:5432/marketplace"
    echo "MIGRATE_DATABASE_URL=postgresql://marketplace:${owner_pw}@db:5432/marketplace"
  } >"$RUNTIME_ENV.new"
  chmod 0600 "$RUNTIME_ENV.new"
  mv -f "$RUNTIME_ENV.new" "$RUNTIME_ENV"
}

wait_healthy() {
  for _ in $(seq 1 45); do
    if curl -fsS --max-time 3 "$HEALTH_URL" >/dev/null 2>&1; then
      log "health check passed through the proxy"
      return 0
    fi
    sleep 2
  done
  return 1
}

pull_images() { # image tag
  local image_tag="$1"
  log "pulling ${repository}:${image_tag}"
  docker pull --quiet "${repository}:${image_tag}" >/dev/null
  if [[ "$migrate" == "1" ]]; then
    docker pull --quiet "${repository}:migrate-${image_tag}" >/dev/null ||
      die "migration image migrate-${image_tag} not found"
  fi
  if docker pull --quiet "${repository}:web-${image_tag}" >/dev/null 2>&1; then
    log "web client image found"
    return 0
  fi
  log "no web client image for this tag: API-only proxy"
  return 1
}

bring_up() { # image tag
  local image_tag="$1" with_web=0
  pull_images "$image_tag" && with_web=1
  render_env "$image_tag" "$with_web" || return 1
  if [[ "$migrate" == "1" ]]; then
    log "starting database"
    compose up -d --wait db || return 1
    log "prisma migrate deploy (owner credentials)"
    compose --profile migrate run --rm migrate || return 1
    apply_app_role || return 1
  fi
  log "compose up"
  compose up -d --wait --remove-orphans || return 1
}

apply_app_role() {
  local app_pw
  app_pw="$(param DB_APP_PASSWORD)" || return 1
  log "least-privilege application role (prisma/sql/app-role.sql) and reference data"
  # The SQL file ships in the migrate image; the password is fed on stdin
  # (psql variable), never on a command line.
  {
    printf "\\\\set app_password '%s'\n" "$app_pw"
    docker run --rm --entrypoint cat "${repository}:migrate-${tag}" prisma/sql/app-role.sql
  } | compose exec -T db psql -U marketplace -d marketplace -v ON_ERROR_STOP=1 -q || return 1
  compose exec -T db psql -U marketplace -d marketplace -v ON_ERROR_STOP=1 -q <<'SQL'
INSERT INTO "Category" ("id", "label", "isActive", "updatedAt")
VALUES (gen_random_uuid(), 'Electronique', true, now()),
       (gen_random_uuid(), 'Maison', true, now()),
       (gen_random_uuid(), 'Livres', true, now())
ON CONFLICT ("label") DO NOTHING;
SQL
  return $?
}

rollback_on_failure() {
  log "deployment of ${tag} FAILED"
  if [[ "$arg" != "rollback" && -n "$current" && "$current" != "$tag" ]]; then
    log "rolling back to ${current}"
    migrate=0
    if bring_up "$current" && wait_healthy; then
      log "rollback to ${current} succeeded; ${tag} is NOT deployed"
    else
      log "rollback to ${current} FAILED too: manual intervention required"
    fi
  fi
  compose ps || true
  exit 1
}

log "deploying ${tag} (migrate=${migrate}) to ${PROJECT}-${ENVIRONMENT}"
aws ecr get-login-password --region "$AWS_REGION" |
  docker login --username AWS --password-stdin "$registry" >/dev/null

if bring_up "$tag" && wait_healthy; then
  if [[ "$tag" != "$current" ]]; then
    [[ -n "$current" ]] && echo "$current" >"$STATE/previous_tag"
    echo "$tag" >"$STATE/current_tag"
  fi
  docker image prune -f >/dev/null || true
  log "deployed ${tag} (previous: $(cat "$STATE/previous_tag" 2>/dev/null || echo none))"
else
  rollback_on_failure
fi
