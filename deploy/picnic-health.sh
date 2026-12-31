#!/usr/bin/env bash
# One check of /api/health, run every 2 minutes by picnic-health.timer and
# installed as /usr/local/sbin/picnic-health. The 3rd failure in a row (about 6
# minutes down) starts one alert; a success resets the count.
#
# Nothing is checked until a first deploy has succeeded. A failure while a deploy
# holds apply.lock is not counted: it restarts the app on purpose and judges its
# own health. The script always exits 0, so the unit never fails.
#
# STATE_DIR, SYSTEMCTL, CURL and HEALTH_URL exist so tests can use stubs.
set -euo pipefail

STATE_DIR=${STATE_DIR:-/var/lib/picnic-deploy}
SYSTEMCTL=${SYSTEMCTL:-systemctl}
CURL=${CURL:-curl}
HEALTH_URL=${HEALTH_URL:-http://127.0.0.1:8792/api/health}
ALERT_AT=3
UNIT=picnic-health.service
COUNT_FILE=$STATE_DIR/health-failures

# Nothing deployed yet.
[[ -e $STATE_DIR/current ]] || exit 0

# Succeeds when a deploy holds the lock. Tried in a subshell so it is let go on return.
lock_held() {
  (
    exec 9>"$STATE_DIR/apply.lock" || exit 1
    ! flock -n 9
  ) 2>/dev/null
}

read_count() {
  local count=0
  if [[ -r $COUNT_FILE ]]; then
    read -r count <"$COUNT_FILE" || true
  fi
  [[ $count =~ ^[0-9]{1,9}$ ]] || count=0
  echo "$((10#$count))"
}

record() {
  local count tmp

  if "$CURL" -fsS --max-time 10 -o /dev/null "$HEALTH_URL"; then
    count=$(read_count)
    rm -f "$COUNT_FILE"
    if ((count > 0)); then
      echo "health: recovered after $count failed checks"
    fi
    return 0
  fi

  if lock_held; then
    echo "health: check failed while a deploy holds the lock; not counted"
    return 0
  fi

  count=$(($(read_count) + 1))

  # Checked by hand: `record ||` below turns off set -e in here.
  if ! tmp=$(mktemp "$STATE_DIR/.health-failures.XXXXXX") || ! echo "$count" >"$tmp" || ! mv -f "$tmp" "$COUNT_FILE"; then
    [[ -z ${tmp:-} ]] || rm -f "$tmp"
    echo "health: ERROR: could not save the failure count ($count) in $COUNT_FILE" >&2
  fi
  echo "health: check failed ($count in a row)"

  if ((count == ALERT_AT)); then
    "$SYSTEMCTL" start --no-block "host-alert@attention:$UNIT.service" ||
      echo "health: ERROR: could not start the alert for $count failed checks in a row" >&2
  fi
}

record || echo "health: ERROR: could not record the check result" >&2
exit 0
