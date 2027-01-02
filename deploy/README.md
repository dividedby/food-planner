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
| Databases a restore replaced     | `/var/lib/picnic/restore-aside-<UTC stamp>/`                     |
| Scripts                          | `/usr/local/sbin/picnic-{deploy,apply,health,restore}`           |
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

### Addresses pasted links can't reach

Picnic fetches the link someone pastes, and refuses private and local addresses. The server's own public address is neither, and a request from the container to it arrives on `docker0`, where rules written for the public interface may not apply. So list it in `/etc/picnic/compose.env`, as IPs or CIDRs, comma-separated (the IPv4 address and the IPv6 prefix):

```sh
IMPORT_BLOCKED_ADDRESSES=<public IPv4>,<IPv6 prefix>/64
```

Deploy again to recreate the container. It's optional and empty by default. A value that can't be read blocks every link, and the log says `import: bad IMPORT_BLOCKED_ADDRESSES`. On the host, `ss -ltn` shows whether anything listens on port 80 or 443 off loopback.

## Updating the installed files

After a change to any installed file, copy it to `/root/picnic-install/` again and run `install-host.sh` with no argument. A deploy logs a warning while an installed copy lags `main`. Never run the installer from the clone.

## Claude's key

Optional. Without it every Claude feature is off, and nothing else changes. To turn on the recipe check:

1. Set a monthly limit of $80 on the API account too.
2. Install the current `compose.yaml` by hand (see above). An older installed copy doesn't pass the key to the app.
3. On the host, as root, add the line `ANTHROPIC_API_KEY=<key>` to `/etc/picnic/compose.env` with an editor, not on a command line. Then run `chmod 600 /etc/picnic/compose.env`: only root reads it, and an installer from before this feature left it readable by every account on the host.
4. Deploy again, which recreates the container.
5. Check it: open a recipe, follow "Have Claude check the wording" and press the button. "Claude couldn’t check it just now" means the call failed, and `docker logs picnic-app-1` has a `claude:` line with the kind of error and its status.

The installer and the deploy scripts neither need the key nor print it. `migrate` doesn't get it.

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

Rolling back swaps the image, not the database. So a migration must work for both the new and the previous release: add first, remove in a later deploy. Rolled back to before "Make this the original" (the `folded` column), don't use "Fix a mistake" or "Which pepper?" there: that release forgets which size a line's amount is for.

## Restoring the database

As root, with a snapshot or a backup (a single `.db` file):

```sh
picnic-restore /var/lib/picnic/pre-deploy/<UTC stamp>-<sha>.db
```

**Which snapshot:** the name ends in the SHA that was being deployed when it was taken. The one from before a release is the **oldest** for that SHA: each retry takes another, of the database as the failed try left it. Only the newest 10 are kept, so copy that one elsewhere before retrying many times.

The `picnic` user reads the file, not root. For a backup only root can read, feed it in like this, from a folder only root can write to (such as `/root`):

```sh
runuser -u picnic -- tee /var/lib/picnic/incoming.db >/dev/null </root/BACKUP.db
picnic-restore /var/lib/picnic/incoming.db
```

Don't `install` or `cp` it into `/var/lib/picnic` as root: the app can write there, and a link planted at the destination would steer root's write elsewhere. Delete `incoming.db` afterwards.

It checks a copy of the file, stops the app, moves `picnic.db`, `-wal`, `-shm` and `-journal` into `/var/lib/picnic/restore-aside-<UTC stamp>/`, puts the copy in their place and deploys the current release, which migrates and starts it. A damaged database can be replaced this way too. Delete the aside folder once you're happy.

A failure or Ctrl-C before the deploy puts the old database back. A failed deploy leaves the restored one and prints how to retry or go back. Either way, the last lines say where things stand.

Don't merge to `main` during a restore: a deploy that queues behind it can be followed by a redeploy of the older release. If the server lost power mid-restore, don't deploy or start the app until you have moved the files in the newest `restore-aside-*` folder back into `/var/lib/picnic`.

Snapshots are for rollbacks, not backups. Backups are defined in a separate private repo: a nightly encrypted job there must use `VACUUM INTO`, never a file copy.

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
| Every link: "can't open that kind"   | `IMPORT_BLOCKED_ADDRESSES` is malformed; the log has `import: bad IMPORT_BLOCKED_ADDRESSES`.                                      |
| Every page says `Forbidden` (403)    | Wrong AUD or team (`ERR_JWT_CLAIM_VALIDATION_FAILED`), or the request didn't come through Access (`no token`).                    |
| `cloudflared-picnic` not running     | `journalctl -u cloudflared-picnic`. It skips starting while the token file is missing. The health timer doesn't watch the tunnel. |

The health check needs no token, so **it passes even when the sign-in settings are wrong**. After editing `compose.env`, deploy again (that recreates the container) and open the site.

## Health timer

Every 2 minutes, `picnic-health` fetches `/api/health`. The third failure in a row (about 6 minutes) starts `host-alert@attention:picnic-health.service.service` once; a success resets the count. It does nothing until a first deploy has succeeded, and doesn't count failures while a deploy holds the lock. Logs: `journalctl -u picnic-health`; the count: `/var/lib/picnic-deploy/health-failures`.
