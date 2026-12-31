#!/usr/bin/env bash
# The forced command of the CI key, run as the unprivileged `picnic` user and
# installed as /usr/local/sbin/picnic-deploy. The only input is the commit SHA
# the client sends (SSH_ORIGINAL_COMMAND). It must be 40 lowercase hex digits
# and on origin/main, so the key can deploy main's history and nothing else.
#
# No Docker access here (the docker group is root): it takes the lock, checks the
# commit out detached (only a reference for the drift check) and hands the SHA to
# picnic-apply through the single sudoers rule.
#
# REPO and APPLY exist so tests can point at a scratch clone and a stub.
set -euo pipefail

REPO=${REPO:-/srv/food-planner}
APPLY=${APPLY:-/usr/local/sbin/picnic-apply}

log() { printf '%s deploy: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
die() {
  log "ERROR: $*" >&2
  exit 1
}

sha="${SSH_ORIGINAL_COMMAND:-${1:-}}"
[[ $sha =~ ^[0-9a-f]{40}$ ]] || die "expected a 40-character lowercase hex commit SHA"

# Never read git config outside the clone's own .git/config.
export HOME=/nonexistent
export GIT_CONFIG_GLOBAL=/dev/null
export GIT_CONFIG_NOSYSTEM=1
export GIT_TERMINAL_PROMPT=0
cd "$REPO" || die "no clone at $REPO"

# One deploy at a time; a second caller waits up to 10 minutes.
exec 9>"$REPO/.git/deploy.lock"
flock -w 600 9 || die "another deploy holds the lock"

git fetch --quiet origin '+refs/heads/main:refs/remotes/origin/main' || die "git fetch failed"
git cat-file -e "$sha^{commit}" 2>/dev/null || die "commit not found after fetch"
git merge-base --is-ancestor "$sha" origin/main || die "commit is not on origin/main"
git checkout --quiet --detach "$sha" || die "checkout of $sha failed"

log "deploying $sha"
# Not exec: the lock on fd 9 is held until this shell exits.
status=0
sudo -n "$APPLY" "$sha" || status=$?
exit "$status"
