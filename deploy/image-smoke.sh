#!/usr/bin/env bash
# Smoke test for a built image, run by CI before anything is pushed:
#
#   deploy/image-smoke.sh <image> <revision>
#
# Runs it the way compose.yaml does (given uid, read-only root, no capabilities,
# tmpfs, memory cap) on a scratch /data. The image's default user isn't root;
# migrating twice works; the app reports the revision; and without a token it
# refuses a page and a static file: 503 with no Access settings, 403 with them.
set -euo pipefail

[[ $# -eq 2 ]] || {
  echo "usage: image-smoke.sh <image> <revision>" >&2
  exit 2
}
image=$1
revision=$2
DOCKER=${DOCKER:-docker}
HEALTH_TRIES=${HEALTH_TRIES:-30}

data=$(mktemp -d)
name=picnic-smoke-$$
cleanup() {
  "$DOCKER" rm -f "$name" >/dev/null 2>&1 || true
  rm -rf "$data"
}
trap cleanup EXIT

die() {
  echo "smoke: ERROR: $*" >&2
  "$DOCKER" logs "$name" >&2 2>/dev/null || true
  exit 1
}

run_args=(
  --user "$(id -u):$(id -g)"
  --read-only --pids-limit 256 --cap-drop ALL --security-opt no-new-privileges:true
  --memory 384m --memory-swap 384m
  --tmpfs /tmp --tmpfs /app/.next/cache
  -v "$data:/data"
  -e DATABASE_PATH=/data/picnic.db
)

# start_and_check <status expected without a token> [more docker run args]
start_and_check() {
  local want=$1 port="" body="" status path i
  shift
  "$DOCKER" rm -f "$name" >/dev/null 2>&1 || true
  "$DOCKER" run -d --name "$name" -p 127.0.0.1::3000 "${run_args[@]}" "$@" "$image" >/dev/null
  port=$("$DOCKER" port "$name" 3000/tcp | head -n1 | sed 's/.*://')
  [[ $port =~ ^[0-9]+$ ]] || die "no published port"

  for ((i = 0; i < HEALTH_TRIES; i++)); do
    if body=$(curl -fsS --max-time 3 "http://127.0.0.1:$port/api/health" 2>/dev/null) &&
      [[ $body == *"\"revision\":\"$revision\""* ]]; then
      echo "smoke: health ok: $body"
      break
    fi
    sleep 1
  done
  ((i < HEALTH_TRIES)) || die "/api/health never reported revision $revision"

  for path in / /icon.svg; do
    status=$(curl -s --max-time 10 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$port$path") ||
      die "no answer for $path"
    [[ $status == "$want" ]] || die "$path without a token answered $status, not $want"
    echo "smoke: $path without a token: $status"
  done
}

uid=$("$DOCKER" run --rm "$image" id -u)
[[ $uid =~ ^[0-9]+$ && $uid != 0 ]] || die "the image runs as uid $uid"
echo "smoke: the image runs as uid $uid"

echo "smoke: migrate, twice"
"$DOCKER" run --rm "${run_args[@]}" "$image" node scripts/migrate.mts
"$DOCKER" run --rm "${run_args[@]}" "$image" node scripts/migrate.mts

echo "smoke: without Access settings"
start_and_check 503

echo "smoke: with dummy Access settings"
start_and_check 403 -e ACCESS_TEAM=smoke-test -e "ACCESS_AUD=$(printf '0%.0s' {1..64})"

echo "smoke: ok"
