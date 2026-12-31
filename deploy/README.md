# Hosting Picnic

Operator runbook for picnic.dvdby.cc (ADR 0005). `<host>` is the server and `owner@example.com` an allowed account; real values live in secrets and in Cloudflare, never in this public repo.

## How it fits together

- **CI builds, the host only pulls.** `deploy.yml` re-runs CI, builds `ghcr.io/dividedby/food-planner:<sha>` for amd64 and arm64, smoke-tests each, then sends the host that SHA over SSH.
- **One image, two commands:** the app and `node scripts/migrate.mts`.
- **Root-owned `compose.yaml`** at `/etc/picnic/`, so a merge can't change what the container may mount or run as. A deploy changes only the image tag.
- **Docker access is root access**, so the CI key never gets it. It can run one command, `picnic-deploy`, as the `picnic` user, who can run one thing as root: `picnic-apply <sha>`.
- **Loopback only** (`127.0.0.1:8792`), reached through Picnic's own Cloudflare Tunnel behind Cloudflare Access. The app checks the Access token itself on every request except `GET`/`HEAD /api/health`. Any local account on the host can reach that port, and gets the health answer and nothing else.

| What                             | Where                                                            |
| -------------------------------- | ---------------------------------------------------------------- |
| Database (and, later, photos)    | `/var/lib/picnic/picnic.db` (`photos/`), mounted as `/data`      |
| Pre-deploy snapshots             | `/var/lib/picnic/pre-deploy/<UTC stamp>-<sha>.db`, newest 10     |
| Deploy state (and the user home) | `/var/lib/picnic-deploy` (root-owned); `current` is the live SHA |
| Config                           | `/etc/picnic/`: `compose.yaml`, `compose.env`, `authorized_keys` |
| Reference clone                  | `/srv/food-planner` (never built or run from)                    |
| Scripts                          | `/usr/local/sbin/picnic-{deploy,apply,health}`                   |
| Units                            | `picnic-health.service`, `.timer`, `cloudflared-picnic.service`  |
| Tunnel token                     | `/etc/cloudflared/picnic.conf` (`TUNNEL_TOKEN=…`, root, 0600)    |

A deploy: the SHA must be on `origin/main`; pull; `VACUUM INTO` snapshot; migrate; start; wait for `/api/health` to report the SHA. If it doesn't, the previous image is started again and the job fails.

## One-time setup

Needs Linux with systemd, Docker Engine with the compose plugin and the `local` log driver, `sqlite3`, `flock`, `curl`, `git`, `cloudflared`, and port 8792 free. The health alert uses the host's `host-alert@.service` template; the installer warns if it is missing.

1. On your computer: `ssh-keygen -t ed25519 -N '' -C picnic-ci -f <path>`.
2. Merge to `main`. The image is pushed; the `deploy` job fails until step 7. Set the `food-planner` package public, so the host can pull without a token.
3. From your own checkout of `main`, read the files, then copy them into a root-only folder:

   ```sh
   ssh root@<host> 'install -d -m 700 /root/picnic-install'
   scp compose.yaml deploy/install-host.sh deploy/picnic-*.sh deploy/picnic-health.service \
     deploy/picnic-health.timer deploy/cloudflared-picnic.service root@<host>:/root/picnic-install/
   ```

4. Keep a second root session open. As root: `bash /root/picnic-install/install-host.sh '<the .pub line>'`. It creates the `picnic` user, folders and clone, installs the files (printing their sha256), one sudoers rule, the restricted key and an sshd drop-in for that user alone, and enables the health timer. It checks sudoers and sshd and restores the old files if either check fails. The tunnel unit is installed but not enabled.
5. Check from your computer: `ssh -i <path> -o IdentitiesOnly=yes picnic@<host> 0000000000000000000000000000000000000000` prints a refusal; with `id` as the command it doesn't run `id`; a fresh root login still works.
6. Create the tunnel and the Access application (next section, steps 1 and 2), then fill in `ACCESS_TEAM` (the team name alone) and `ACCESS_AUD` (the application's AUD tag) in `/etc/picnic/compose.env`.
7. Create the GitHub environment `production` (deployment branch `main` only) with the secrets `VPS_HOST`, `VPS_USER` (`picnic`), `VPS_SSH_KEY` (the private key file) and `VPS_SSH_KNOWN_HOSTS` (`ssh-keyscan <host>`, fingerprint checked on the host). Run the `deploy` workflow; it ends with `done: running <sha>`.
8. Finish Cloudflare.

After a change to any installed file, copy it to `/root/picnic-install/` again and run `install-host.sh` with no argument. A deploy logs a warning while an installed copy lags `main`. Never run the installer from the clone.

## Cloudflare

In this order, so the app is never reachable without sign-in:

1. **Tunnel:** create a tunnel for Picnic alone, with no ingress route yet. Don't use `cloudflared service install`, which takes over the default unit.
2. **Access application** for `picnic.dvdby.cc`: Google sign-in, one Allow policy listing the household's accounts (`owner@example.com`).
3. **DNS record** pointing `picnic.dvdby.cc` at the tunnel.
4. **Token:** on the host, create `/etc/cloudflared/picnic.conf` with an editor (not on a command line), holding `TUNNEL_TOKEN=<token>`; `chmod 600`. Then `systemctl enable --now cloudflared-picnic.service`.
5. **Check signed out:** `curl -sI https://picnic.dvdby.cc/` and `/api/health` answer with a redirect to Access.
6. Only then add the tunnel's **ingress route** for `picnic.dvdby.cc` to `http://127.0.0.1:8792`.
7. Sign in on a phone. Check that the pages load, and that "Add to Home Screen" shows the name and icon.

## Rollback

Run an older commit of `main` again; its image must still be in GHCR:

```sh
sudo -u picnic /usr/local/sbin/picnic-deploy <sha>
```

The same command is the manual deploy when Actions is down.

Rolling back swaps the image, not the database. So a migration must work for both the new and the previous release: add first, remove in a later deploy.

## Restoring the database

A snapshot is `pre-deploy/<UTC stamp>-<sha>.db`, taken while deploying `<sha>`. The one from before a release is the **oldest** for its SHA: each retry takes another, of the database as the failed try left it. Only the newest 10 are kept, so copy that one elsewhere before retrying many times.

As root, set `src` to a snapshot or a backup (a single `.db` file) and paste the whole block. It stops at the first error, and leaves the database alone unless `src` passes SQLite's integrity check.

```sh
(
  src='/var/lib/picnic/pre-deploy/STAMP-SHA.db'
  set -eu
  db=/var/lib/picnic/picnic.db
  id=$(date -u +%Y%m%dT%H%M%SZ)-$$
  new=/var/lib/picnic/restore-$id.db
  old=/var/lib/picnic/before-restore-$id.db
  sha=$(cat /var/lib/picnic-deploy/current)
  compose="docker compose -f /etc/picnic/compose.yaml --env-file /etc/picnic/compose.env"
  state=untouched
  finish() {
    rc=$?
    rm -f "$new" "$new-wal" "$new-shm"
    [ "$rc" = 0 ] && return
    case $state in
      untouched) echo "Restore failed. The database and the app were not touched." >&2 ;;
      stopped) echo "Restore failed and the app is stopped. Start it again: IMAGE_TAG=$sha $compose start app" >&2 ;;
      replaced) echo "The database was replaced but the deploy failed. Run it again: sudo -u picnic /usr/local/sbin/picnic-deploy $sha (the old database is $old)" >&2 ;;
    esac
  }
  trap finish EXIT

  [ -s "$src" ] || { echo "$src is missing or empty" >&2; exit 1; }
  if [ "$src" -ef "$db" ]; then echo "src is the live database" >&2; exit 1; fi
  install -o picnic -g picnic -m 600 "$src" "$new"
  [ "$(runuser -u picnic -- sqlite3 "$new" 'PRAGMA integrity_check')" = ok ] ||
    { echo "$src fails the integrity check" >&2; exit 1; }

  exec 9>/var/lib/picnic-deploy/apply.lock # no deploy while the database moves
  flock -w 600 9
  state=stopped
  IMAGE_TAG=$sha $compose stop app
  runuser -u picnic -- sqlite3 "$db" "VACUUM INTO '$old'"
  runuser -u picnic -- rm -f "$db-wal" "$db-shm"
  runuser -u picnic -- mv "$new" "$db"
  state=replaced
  exec 9>&-

  sudo -u picnic /usr/local/sbin/picnic-deploy "$sha" # migrates and starts
  echo "Restored. Delete $old once you're happy."
)
```

If the safety copy (`VACUUM INTO`) fails because the current database is damaged, move `picnic.db`, `picnic.db-wal` and `picnic.db-shm` elsewhere together, then run the block again.

Snapshots are for rollbacks, not backups. Backups are defined in a separate private repo: a nightly encrypted job there covers the database (and later the photos) and must use `VACUUM INTO`, never a file copy.

## Failure modes

`docker logs picnic-app-1` is the app's log; the deploy's is in the Actions run.

| Symptom                              | Cause and fix                                                                                                                     |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| `deploy` job: `secret … is not set`  | Setup step 7.                                                                                                                     |
| `ACCESS_… is empty`; nothing changed | Fill in `compose.env`, run the job again.                                                                                         |
| Pull fails                           | The package isn't public, or the image for that SHA was never pushed.                                                             |
| Migration fails                      | The old app is still running; the error is in the job log.                                                                        |
| `rolled back, healthy` and a red job | The new release never reported healthy.                                                                                           |
| `another apply holds the lock`       | A deploy waits 10 minutes for the one before it. Run it again.                                                                    |
| SSH refused for `picnic`             | If sshd limits logins with `AllowUsers` or `AllowGroups`, add `picnic`.                                                           |
| Every page says `Unavailable` (503)  | `ACCESS_TEAM` or `ACCESS_AUD` is malformed, or Access's keys can't be fetched. The log has `access: 503 …`.                       |
| Every page says `Forbidden` (403)    | Wrong AUD or team (`ERR_JWT_CLAIM_VALIDATION_FAILED`), or the request didn't come through Access (`no token`).                    |
| `cloudflared-picnic` not running     | `journalctl -u cloudflared-picnic`. It skips starting while the token file is missing. The health timer doesn't watch the tunnel. |

The health check needs no token, so **it passes even when the sign-in settings are wrong**. After editing `compose.env`, deploy again (that recreates the container) and open the site.

## Health timer

Every 2 minutes, `picnic-health` fetches `/api/health`. The third failure in a row (about 6 minutes) starts `host-alert@attention:picnic-health.service.service` once; a success resets the count. It does nothing until a first deploy has succeeded, and doesn't count failures while a deploy holds the lock. Logs: `journalctl -u picnic-health`; the count: `/var/lib/picnic-deploy/health-failures`.
