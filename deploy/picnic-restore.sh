#!/usr/bin/env bash
# Replaces the live database with a snapshot or a backup, and keeps the old one.
# Installed as /usr/local/sbin/picnic-restore and run by hand, as root. No
# sudoers rule lists it, so the CI key can't reach it.
#
#   picnic-restore <file.db>
#
#   1. refuse, touching nothing, if the file or the host isn't ready;
#   2. copy the file into the data folder and check the copy;
#   3. take apply.lock, stop the app and confirm it stopped;
#   4. move picnic.db, -wal, -shm and -journal together into
#      restore-aside-<stamp>/, then rename the copy into place;
#   5. deploy the current release again, which migrates, starts and checks it.
#
# A failure, or INT, TERM or HUP, before step 5 puts everything back as it was. In
# step 5 the restored database stays, and the commands to go either way are
# printed. The old database is never deleted or VACUUMed, so a damaged one can be
# replaced too. The variables below are overridable for tests.
set -euo pipefail

COMPOSE_FILE=${COMPOSE_FILE:-/etc/picnic/compose.yaml}
ENV_FILE=${ENV_FILE:-/etc/picnic/compose.env}
STATE_DIR=${STATE_DIR:-/var/lib/picnic-deploy}
DATA_DIR=${DATA_DIR:-/var/lib/picnic}
DEPLOY=${DEPLOY:-/usr/local/sbin/picnic-deploy}
DOCKER=${DOCKER:-docker}
# Prefix that runs a command as the service user. Empty string: run as the caller.
RUN_AS=${RUN_AS-runuser -u picnic --}
RESTORE_UID=${RESTORE_UID:-$EUID}
# The database and the files SQLite keeps beside it. picnic.db stays first: the
# commands for going back rely on it.
FILES=(picnic.db picnic.db-wal picnic.db-shm picnic.db-journal)
# picnic-deploy would take this over its argument.
unset SSH_ORIGINAL_COMMAND

log() { printf '%s restore: %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$*"; }
say() { printf '%s\n' "$*" >&2; }
die() {
  log "ERROR: $*" >&2
  exit 1
}

# What has been started, for finish().
sha="" tmp="" aside="" had="" stamp=""
stopping=0 was_running=0 recorded=0 deploying=0 finished=0
wrap=()

compose() {
  IMAGE_TAG=$sha "${wrap[@]}" "$DOCKER" compose -f "$COMPOSE_FILE" --env-file "$ENV_FILE" "$@"
}

as_service() {
  local -a prefix=()
  [[ -z $RUN_AS ]] || read -ra prefix <<<"$RUN_AS"
  "${wrap[@]}" "${prefix[@]}" "$@"
}

# 0: the app is up. 1: it is stopped. 2: docker can't say.
app_up() {
  local id
  id=$(compose ps -q --status running --status restarting --status paused app) || return 2
  [[ -n $id ]]
}

# The same commands as text, for the operator to run.
compose_hint() { echo "IMAGE_TAG=$sha $DOCKER compose -f $COMPOSE_FILE --env-file $ENV_FILE"; }
as_hint() { echo "${RUN_AS:+$RUN_AS }"; }

say_app_state() {
  local up=0
  app_up || up=$?
  case $up in
  0) say "The app is running." ;;
  1)
    say "The app is STOPPED. Start it:"
    say "  $(compose_hint) start app"
    ;;
  *) say "Docker can't say whether the app is running: check with docker ps." ;;
  esac
}

# Step 5 had begun: the restored database stays.
report_deploy_failure() {
  local hint
  hint=$(as_hint)
  say "RESTORE NOT FINISHED: the deploy of $sha failed or was interrupted."
  say "The restored database is in place. The old one is in $aside."
  say_app_state
  say "To retry:"
  say "  ${hint}$DEPLOY $sha"
  [[ " $had " == *" picnic.db "* ]] || return 0
  # Safe to paste again: only an old file still aside is moved back, and nothing is overwritten.
  say "To go back to the old database:"
  say "  $(compose_hint) stop app &&"
  say "    ${hint}sh -c 'cd $DATA_DIR && u=\$(mktemp -d restore-undone-XXXXXX) && if [ -e $aside/picnic.db ]; then for f in ${FILES[*]}; do [ ! -e \$f ] || mv \$f \$u/ || exit 1; done; fi && for f in ${FILES[*]}; do [ -e $aside/\$f ] || continue; [ ! -e \$f ] || mv \$f \$u/ || exit 1; mv $aside/\$f \$f || exit 1; done' &&"
  say "    ${hint}$DEPLOY $sha"
}

# Before step 5: returns the old files. What to move is read from the disk, so a
# signal between a move and the next line loses nothing.
put_back() {
  local f ok=1 hint
  if ((recorded)); then
    for f in "${FILES[@]}"; do
      if [[ -e $aside/$f ]]; then
        # The old file is aside, so anything in its place is ours, and mv replaces it. An rm here could
        # hit an old file that had already moved back.
        as_service mv -f -- "$aside/$f" "$DATA_DIR/$f" || ok=0
        [[ ! -e $aside/$f ]] || ok=0
      elif [[ " $had " != *" $f "* && -e $DATA_DIR/$f ]]; then
        as_service rm -f -- "$DATA_DIR/$f" || ok=0
      fi
    done
    for f in $had; do
      [[ -e $DATA_DIR/$f ]] || ok=0
    done
  fi
  [[ -z $tmp ]] || as_service rm -f -- "$tmp" "$tmp-wal" "$tmp-shm" "$tmp-journal"

  if ((! ok)); then
    hint=$(as_hint)
    say "RESTORE FAILED, and the old database could not be put back."
    say "Do NOT start the app or deploy until you have finished by hand."
    for f in "${FILES[@]}"; do
      [[ ! -e $DATA_DIR/$f ]] || say "found: $DATA_DIR/$f"
      [[ ! -e $aside/$f ]] || say "found: $aside/$f (old, belongs in $DATA_DIR)"
    done
    say "Finish by hand (safe to paste again):"
    for f in "${FILES[@]}"; do
      [[ ! -e $aside/$f ]] ||
        say "  { [ ! -e $aside/$f ] || ${hint}mv -f $aside/$f $DATA_DIR/$f; } &&"
    done
    say "  $(compose_hint) start app"
    return
  fi

  ((! recorded)) || [[ ! -d $aside ]] || as_service rmdir -- "$aside"
  say "Restore failed. The database is as it was."
  if ((! stopping)); then
    say "The app was not touched."
  elif ((! was_running)); then
    say "The app was not running before, and was left stopped."
  else
    compose start app >&2
    say_app_state
  fi
}

finish() {
  local status=$?
  # Nothing may cut the recovery short, not even a closed terminal.
  trap '' HUP INT TERM PIPE
  set +e
  ((! finished)) || exit 0
  ((status)) || status=1
  # runuser and docker set their own signal handlers, so they also get a session
  # of their own, out of reach of a second Ctrl-C.
  ! command -v setsid >/dev/null || wrap=(setsid -w)
  if ((deploying)); then
    report_deploy_failure
  else
    put_back
  fi
  exit "$status"
}
# The exit status can't be trusted after a signal; finish() goes by `finished`.
trap finish EXIT
trap 'trap "" HUP INT TERM; exit 129' HUP
trap 'trap "" HUP INT TERM; exit 130' INT
trap 'trap "" HUP INT TERM; exit 143' TERM
trap '' PIPE

# 1. Refusals.
[[ $RESTORE_UID -eq 0 ]] || die "run as root"
[[ $# -eq 1 ]] || die "usage: picnic-restore <file.db>"
[[ -f $1 && -s $1 ]] || die "$1 is missing or empty"
src=$(readlink -f -- "$1")
db=$DATA_DIR/picnic.db
[[ ! $src -ef $db ]] || die "$1 is the live database"
# A database with a -wal or -journal beside it is not one file: copied alone it is missing or half-written rows.
for suffix in -wal -journal; do
  [[ ! -s $src$suffix ]] || die "$src has a $suffix file beside it; make a single file with VACUUM INTO first"
done
[[ -d $DATA_DIR ]] || die "no data folder at $DATA_DIR"
[[ -r $ENV_FILE && -r $COMPOSE_FILE ]] || die "cannot read $ENV_FILE and $COMPOSE_FILE"
[[ -x $DEPLOY ]] || die "$DEPLOY is not installed"
stamp=$(date -u +%Y%m%dT%H%M%SZ)
aside=$DATA_DIR/restore-aside-$stamp

# Checked now to refuse early, and again under the lock: a deploy or another
# restore can finish while we wait for it.
check_host() {
  sha=""
  if [[ -r $STATE_DIR/current ]]; then
    read -r sha <"$STATE_DIR/current" || true
  fi
  [[ $sha =~ ^[0-9a-f]{40}$ ]] || die "no release is recorded in $STATE_DIR/current"
  [[ ! -e $aside && ! -L $aside ]] || die "$aside already exists; try again"
}
check_host

# 2. A copy to work from. The service user reads the source, never root: the data folder is that user's, and a
# link planted there must not make root hand it a protected file. So the fix below names no resolved path.
tmp=$DATA_DIR/restore-new-$stamp-$$.db
as_service install -m 600 -- "$src" "$tmp" ||
  die "picnic cannot copy $1. If only root can read it, and it sits where only root can write (such as /root), run: $(as_hint)tee $DATA_DIR/incoming.db >/dev/null </root/BACKUP.db, then restore $DATA_DIR/incoming.db"
check=$(as_service sqlite3 "$tmp" 'PRAGMA integrity_check') || check=""
[[ $check == ok ]] || die "$src failed the integrity check"
tables=$(as_service sqlite3 "$tmp" "SELECT count(*) FROM sqlite_master WHERE type = 'table'") || tables=0
[[ $tables =~ ^[1-9][0-9]*$ ]] || die "$src has no tables"

# 3. No deploy while the database moves, and no app.
exec 9>"$STATE_DIR/apply.lock"
flock -w 600 9 || die "a deploy holds the lock"
check_host
up=0
app_up || up=$?
((up < 2)) || die "docker can't say whether the app is running"
((up)) || was_running=1
stopping=1
compose stop app || die "cannot stop the app"
up=0
app_up || up=$?
((up == 1)) || die "the app did not stop"

# 4. The swap. The app is stopped, so the list of files is final.
for f in "${FILES[@]}"; do
  if [[ -e $DATA_DIR/$f ]]; then had+=" $f"; fi
done
recorded=1
as_service mkdir -- "$aside" || die "cannot create $aside"
for f in $had; do
  as_service mv -- "$DATA_DIR/$f" "$aside/$f" || die "cannot move $f aside"
done
as_service mv -- "$tmp" "$db" || die "cannot put the copy in place"

# 5. The normal deploy, which takes the lock itself.
deploying=1
exec 9>&-
log "restored $src; deploying $sha"
as_service "$DEPLOY" "$sha" || die "the deploy failed"
finished=1
log "done. The old database is in $aside; delete that folder once you're happy."
