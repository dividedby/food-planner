#!/usr/bin/env bash
# Host setup for deploy-on-push, run by the operator as root. Safe to repeat.
#
#   bash /root/picnic-install/install-host.sh '<CI public key line>'   # first time
#   bash /root/picnic-install/install-host.sh                          # reinstall the files
#
# Run it from a root-owned copy, never from the clone: the `picnic` user can
# rewrite /srv/food-planner and this runs as root. It installs the files next to
# itself (FILES below), refuses any not owned by root, and never runs git as
# root. It installs no packages and never handles the tunnel token. What it does
# is in deploy/README.md. Keep a second root SSH session open while it runs.
set -euo pipefail

SVC_USER=picnic
SRC_DIR=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
CLONE=/srv/food-planner
REPO_URL=https://github.com/dividedby/food-planner.git
ETC_DIR=/etc/picnic
DATA_DIR=/var/lib/picnic
STATE_DIR=/var/lib/picnic-deploy
SBIN_DIR=/usr/local/sbin
UNIT_DIR=/etc/systemd/system
PRIV_DROPIN=/etc/sudoers.d/picnic-deploy
SSHD_DROPIN=/etc/ssh/sshd_config.d/60-picnic-deploy.conf
AK=$ETC_DIR/authorized_keys
DEPLOY_DEST=$SBIN_DIR/picnic-deploy
APPLY_DEST=$SBIN_DIR/picnic-apply
TUNNEL_UNIT=cloudflared-picnic.service
TUNNEL_ENV=/etc/cloudflared/picnic.conf

die() {
  echo "install-host: $*" >&2
  exit 1
}

[[ $EUID -eq 0 ]] || die "run as root"

usage="usage: install-host.sh ['<CI public key line>']"
[[ $# -le 1 && ${1:-} != -* ]] || die "$usage"
key=${1:-}

FILES=(
  picnic-deploy.sh
  picnic-apply.sh
  picnic-health.sh
  picnic-restore.sh
  picnic-health.service
  picnic-health.timer
  cloudflared-picnic.service
  compose.yaml
)
for name in "${FILES[@]}"; do
  f=$SRC_DIR/$name
  [[ -f $f ]] || die "missing $f (copy $name next to this script)"
  [[ ! -L $f ]] || die "$f is a symlink; copy the real file"
  [[ $(stat -c %u "$f") -eq 0 ]] || die "$f must be owned by root, not a clone the service user controls"
  (($((8#$(stat -c %a "$f") & 8#022)) == 0)) || die "$f must not be group- or world-writable"
done
[[ $(stat -c %u "$SRC_DIR") -eq 0 ]] || die "$SRC_DIR must be owned by root"
(($((8#$(stat -c %a "$SRC_DIR") & 8#022)) == 0)) || die "$SRC_DIR must not be group- or world-writable"

for cmd in docker sqlite3 flock curl git runuser visudo sshd systemctl cloudflared; do
  command -v "$cmd" >/dev/null 2>&1 || die "$cmd is not installed"
done
docker compose version >/dev/null 2>&1 || die "the docker compose plugin is not installed"

if [[ -n $key ]]; then
  [[ $key != *$'\n'* ]] || die "the key must be one line"
  read -r ktype kblob _ <<<"$key"
  case $ktype in
  ssh-* | ecdsa-* | sk-*) ;;
  *) die "the key line must start with the key type (ssh-ed25519 ...), without options" ;;
  esac
  ssh-keygen -l -f /dev/stdin <<<"$key" >/dev/null 2>&1 || die "ssh-keygen does not accept that key"
fi

tmp_files=()
cleanup() { rm -f "${tmp_files[@]}"; }
trap cleanup EXIT

# 1. The user and the folders.
if ! id -u "$SVC_USER" >/dev/null 2>&1; then
  useradd --system --user-group --home-dir "$STATE_DIR" --no-create-home --shell /bin/bash "$SVC_USER"
  echo "created user $SVC_USER"
fi
# The home must be a root-owned folder the user can't write to, never the clone: under a forced command bash
# can read ~/.bashrc and git reads ~/.gitconfig, and a file committed to main must not run as this user.
if [[ $(getent passwd "$SVC_USER" | cut -d: -f6) != "$STATE_DIR" ]]; then
  usermod -d "$STATE_DIR" "$SVC_USER"
  echo "set $SVC_USER's home to $STATE_DIR"
fi
# `*` is "no valid password" without locking the account, which some sshd setups refuse for key logins.
usermod -p '*' "$SVC_USER"
if [[ $(getent passwd "$SVC_USER" | cut -d: -f7) != /bin/bash ]]; then
  usermod -s /bin/bash "$SVC_USER"
  echo "set $SVC_USER's shell to /bin/bash"
fi
groups=$(id -nG "$SVC_USER")
if [[ " $groups " == *" docker "* ]]; then
  die "$SVC_USER is in the docker group, which is root-equivalent; remove it (gpasswd -d $SVC_USER docker) and re-run"
fi

install -d -o root -g "$SVC_USER" -m 0750 "$ETC_DIR"
install -d -o "$SVC_USER" -g "$SVC_USER" -m 0700 "$DATA_DIR"
install -d -o root -g root -m 0755 "$STATE_DIR"
install -d -o "$SVC_USER" -g "$SVC_USER" -m 0755 "$CLONE"
if [[ ! -d $CLONE/.git ]]; then
  runuser -u "$SVC_USER" -- env HOME="$STATE_DIR" GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 \
    GIT_TERMINAL_PROMPT=0 git clone --quiet "$REPO_URL" "$CLONE"
  echo "cloned $REPO_URL to $CLONE"
fi

# 2. The scripts and compose.yaml. Copy first, then hash and install the copy, so a file can't be swapped in
# between. Compare the printed hashes with `shasum -a 256` on your own checkout.
install_file() {
  local src=$SRC_DIR/$1 dest=$2 mode=$3 copy
  copy=$(mktemp)
  tmp_files+=("$copy")
  cp -- "$src" "$copy"
  case $src in
  *.sh) bash -n "$copy" || die "$src does not parse; nothing was installed from it" ;;
  esac
  echo "$1 sha256: $(sha256sum "$copy" | cut -d' ' -f1)"
  install -o root -g root -m "$mode" "$copy" "$dest"
}

install_file picnic-deploy.sh "$DEPLOY_DEST" 0755
install_file picnic-apply.sh "$APPLY_DEST" 0755
install_file picnic-health.sh "$SBIN_DIR/picnic-health" 0755
install_file picnic-restore.sh "$SBIN_DIR/picnic-restore" 0755
install_file compose.yaml "$ETC_DIR/compose.yaml" 0644

if [[ ! -e $ETC_DIR/compose.env ]]; then
  env_tmp=$(mktemp)
  tmp_files+=("$env_tmp")
  cat >"$env_tmp" <<EOF
# Read by compose. Kept by later runs of install-host.sh.
PICNIC_UID=$(id -u "$SVC_USER")
PICNIC_GID=$(id -g "$SVC_USER")
# From Cloudflare Access: the team name alone, and the application's AUD tag.
# Nothing deploys while either is empty.
ACCESS_TEAM=
ACCESS_AUD=
# Optional: this server's public IPv4 address and IPv6 prefix, comma-separated,
# so a pasted recipe link can't reach it (deploy/README.md).
IMPORT_BLOCKED_ADDRESSES=
EOF
  install -o root -g root -m 0644 "$env_tmp" "$ETC_DIR/compose.env"
  echo "created $ETC_DIR/compose.env"
else
  echo "kept $ETC_DIR/compose.env"
fi

# 3. The one privileged command, validated before it is put in place. The apply script re-validates its argument.
priv_tmp=$(mktemp)
tmp_files+=("$priv_tmp")
cat >"$priv_tmp" <<EOF
Defaults!$APPLY_DEST env_reset
$SVC_USER ALL=(root) NOPASSWD: $APPLY_DEST *
EOF
visudo -cf "$priv_tmp" >/dev/null || die "visudo rejected the privilege rule"
priv_backup=""
if [[ -e $PRIV_DROPIN ]]; then
  priv_backup=$(mktemp)
  tmp_files+=("$priv_backup")
  cp -p "$PRIV_DROPIN" "$priv_backup"
fi
install -o root -g root -m 0440 "$priv_tmp" "$PRIV_DROPIN"
# A broken file in /etc/sudoers.d can lock everyone out of sudo, so check the whole set too.
if ! visudo -c >/dev/null; then
  if [[ -n $priv_backup ]]; then
    cp -p "$priv_backup" "$PRIV_DROPIN"
  else
    rm -f "$PRIV_DROPIN"
  fi
  die "visudo -c rejected the full configuration; restored the previous $PRIV_DROPIN (or removed the new one)"
fi
echo "installed $PRIV_DROPIN"

# 4. The key file, created before sshd is pointed at it. sshd reads it as the target user, so root:picnic
# 0640 (a root-only 0600 file would silently reject the key); sshd's StrictModes still sees root as owner.
[[ -e $AK ]] || install -o root -g "$SVC_USER" -m 0640 /dev/null "$AK"
if [[ -n $key ]]; then
  if grep -qF -- "$kblob" "$AK"; then
    echo "key already authorized: $(ssh-keygen -l -f /dev/stdin <<<"$key")"
  else
    printf 'restrict,command="%s" %s\n' "$DEPLOY_DEST" "$key" >>"$AK"
    echo "authorized: $(ssh-keygen -l -f /dev/stdin <<<"$key")"
  fi
fi
chown root:"$SVC_USER" "$AK"
chmod 0640 "$AK"

# 5. The sshd drop-in, with a backup to restore if sshd -t or the root-scope check fails.
backup=""
if [[ -e $SSHD_DROPIN ]]; then
  backup=$(mktemp)
  tmp_files+=("$backup")
  cp -p "$SSHD_DROPIN" "$backup"
fi
restore_sshd() {
  if [[ -n $backup ]]; then
    cp -p "$backup" "$SSHD_DROPIN"
  else
    rm -f "$SSHD_DROPIN"
  fi
}

ssh_tmp=$(mktemp)
tmp_files+=("$ssh_tmp")
cat >"$ssh_tmp" <<EOF
# Managed by deploy/install-host.sh. Applies to the CI deploy user only.
Match User $SVC_USER
    AuthorizedKeysFile $AK
    AuthenticationMethods publickey
    PasswordAuthentication no
    KbdInteractiveAuthentication no
    X11Forwarding no
    AllowTcpForwarding no
EOF
install -o root -g root -m 0644 "$ssh_tmp" "$SSHD_DROPIN"

if ! sshd -t; then
  restore_sshd
  die "sshd -t failed; the previous sshd drop-in was restored and sshd was not reloaded"
fi

root_keys=$(sshd -T -C user=root,host=localhost,addr=127.0.0.1 | grep -i '^authorizedkeysfile' || true)
if [[ -z $root_keys ]]; then
  restore_sshd
  die "could not read root's authorizedkeysfile from sshd -T; restored, sshd was not reloaded"
fi
if [[ $root_keys == *"$ETC_DIR"* ]]; then
  restore_sshd
  die "the drop-in leaks into root's settings ($root_keys); restored, sshd was not reloaded"
fi

svc_keys=$(sshd -T -C "user=$SVC_USER,host=localhost,addr=127.0.0.1" | grep -i '^authorizedkeysfile' || true)
if [[ $svc_keys != *"$AK"* ]]; then
  restore_sshd
  die "sshd does not apply the drop-in to $SVC_USER (is the Include of sshd_config.d missing?); restored, sshd was not reloaded"
fi

# Where sshd is socket-activated ssh.service may be inactive; each new connection then reads the new config.
systemctl try-reload-or-restart ssh
echo "sshd config in place (reloaded if ssh.service was running)"

# 6. The units. The tunnel is installed only: enabling it is the operator's step, once its token file exists.
install_file picnic-health.service "$UNIT_DIR/picnic-health.service" 0644
install_file picnic-health.timer "$UNIT_DIR/picnic-health.timer" 0644
install_file "$TUNNEL_UNIT" "$UNIT_DIR/$TUNNEL_UNIT" 0644
systemctl daemon-reload
# Safe from the start: it checks nothing until a deploy has succeeded.
systemctl enable --now picnic-health.timer
systemctl restart picnic-health.timer
if ! systemctl cat host-alert@.service >/dev/null 2>&1; then
  echo "WARNING: host-alert@.service is not installed on this host; the health alert will not be delivered" >&2
fi

echo
echo "summary"
echo "  scripts:       $DEPLOY_DEST, $APPLY_DEST, $SBIN_DIR/picnic-health, $SBIN_DIR/picnic-restore"
echo "  compose:       $ETC_DIR/compose.yaml, $ETC_DIR/compose.env"
echo "  privilege:     $PRIV_DROPIN"
echo "  authorized:    $AK ($(grep -c . "$AK" || true) key line(s))"
echo "  sshd drop-in:  $SSHD_DROPIN"
echo "  health timer:  $(systemctl is-enabled picnic-health.timer 2>/dev/null || true) / $(systemctl is-active picnic-health.timer || true)"
echo "  tunnel:        $(systemctl is-enabled "$TUNNEL_UNIT" 2>/dev/null || true) / $(systemctl is-active "$TUNNEL_UNIT" || true)"
echo "Next steps (deploy/README.md):"
echo "  1. fill in ACCESS_TEAM and ACCESS_AUD in $ETC_DIR/compose.env;"
echo "  2. put TUNNEL_TOKEN=... in $TUNNEL_ENV (root, 0600), then: systemctl enable --now $TUNNEL_UNIT"
echo "     (if it was already running and its unit changed: systemctl restart $TUNNEL_UNIT)"
echo "Check from another machine before closing your root session:"
echo "  a fresh root login still works;"
echo "  the CI key with a command of 0000000000000000000000000000000000000000 prints a refusal;"
echo "  the CI key with a command of id does not run id."
