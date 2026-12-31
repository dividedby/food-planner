import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Runs the real host scripts against stubbed docker, sudo, runuser, curl,
// sqlite3 and systemctl. The stubs record every call in calls.log; files in the
// stub folder switch their behavior.

const haveTools = ["bash", "git", "flock"].every(
  (tool) => spawnSync("sh", ["-c", `command -v ${tool}`]).status === 0,
);

const SHA_A = "a".repeat(40);
const SHA_B = "b".repeat(40);
const IMAGE = "ghcr.io/dividedby/food-planner";
const SETTINGS = `ACCESS_TEAM=test-team\nACCESS_AUD=${"0".repeat(64)}\n`;

const scriptPath = (name: string) =>
  fileURLToPath(new URL(`../../deploy/${name}`, import.meta.url));

const STUBS: Record<string, string> = {
  docker: String.raw`#!/usr/bin/env bash
echo "docker IMAGE_TAG=$IMAGE_TAG $*" >>"$STUB_DIR/calls.log"
case "$*" in
*" pull app"*) [[ -e $STUB_DIR/fail-pull ]] && exit 1 ;;
*" run --rm -T migrate"*)
  [[ -e $STUB_DIR/fail-migrate ]] && exit 1
  if [[ -f $DATA_DIR/picnic.db ]]; then echo " migrated" >>"$DATA_DIR/picnic.db"; fi
  ;;
*" up -d app"*) printf '%s' "$IMAGE_TAG" >"$STUB_DIR/running" ;;
*" stop app"*) rm -f "$STUB_DIR/running" ;;
"image ls"*) cat "$STUB_DIR/images" 2>/dev/null ;;
esac
exit 0
`,
  curl: String.raw`#!/usr/bin/env bash
echo "curl $*" >>"$STUB_DIR/calls.log"
[[ -r $STUB_DIR/running ]] || exit 7
running=$(cat "$STUB_DIR/running")
if [[ -r $STUB_DIR/unhealthy && $running == "$(cat "$STUB_DIR/unhealthy")" ]]; then
  exit 22
fi
printf '{"ok":true,"revision":"%s"}' "$running"
`,
  sudo: String.raw`#!/usr/bin/env bash
echo "sudo $*" >>"$STUB_DIR/calls.log"
[[ $1 == -n ]] && shift
exec "$@"
`,
  runuser: String.raw`#!/usr/bin/env bash
echo "runuser $*" >>"$STUB_DIR/calls.log"
shift 3
exec "$@"
`,
  sqlite3: String.raw`#!/usr/bin/env bash
echo "sqlite3 $*" >>"$STUB_DIR/calls.log"
target=$(printf '%s' "$2" | sed "s/.*INTO '\\(.*\\)'.*/\\1/")
if [[ -e $STUB_DIR/fail-sqlite ]]; then
  printf 'half a database' >"$target"
  exit 1
fi
# Like VACUUM INTO, which refuses a target that has something in it.
[[ -s $target ]] && exit 1
cp "$1" "$target"
`,
  // Gives the snapshot stamps listed in the stub folder, one per call.
  date: String.raw`#!/usr/bin/env bash
if [[ $* == "-u +%Y%m%dT%H%M%SZ" && -s $STUB_DIR/stamps ]]; then
  head -n1 "$STUB_DIR/stamps"
  sed 1d "$STUB_DIR/stamps" >"$STUB_DIR/stamps.rest"
  mv "$STUB_DIR/stamps.rest" "$STUB_DIR/stamps"
else
  exec /bin/date "$@"
fi
`,
  systemctl: String.raw`#!/usr/bin/env bash
echo "systemctl $*" >>"$STUB_DIR/calls.log"
[[ -e $STUB_DIR/fail-systemctl ]] && exit 1
exit 0
`,
  // Stands in for picnic-apply when only the deploy script is under test.
  apply: String.raw`#!/usr/bin/env bash
echo "apply $*" >>"$STUB_DIR/calls.log"
exit "$(cat "$STUB_DIR/apply-status" 2>/dev/null || echo 0)"
`,
};

interface Sandbox {
  root: string;
  stub: string;
  state: string;
  data: string;
  env: Record<string, string>;
}

const sandboxes: string[] = [];

function makeSandbox(): Sandbox {
  const root = mkdtempSync(join(tmpdir(), "picnic-deploy-test-"));
  sandboxes.push(root);
  const bin = join(root, "bin");
  const stub = join(root, "stub");
  const state = join(root, "state");
  const data = join(root, "data");
  for (const dir of [bin, stub, state, data]) mkdirSync(dir);
  for (const [name, body] of Object.entries(STUBS)) {
    writeFileSync(join(bin, name), body, { mode: 0o755 });
  }
  writeFileSync(join(root, "compose.yaml"), "name: picnic\n");
  writeFileSync(join(root, "compose.env"), SETTINGS);
  return {
    root,
    stub,
    state,
    data,
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: root,
      STUB_DIR: stub,
      COMPOSE_FILE: join(root, "compose.yaml"),
      ENV_FILE: join(root, "compose.env"),
      STATE_DIR: state,
      DATA_DIR: data,
      REPO: join(root, "no-clone"),
      HEALTH_TRIES: "2",
      HEALTH_PAUSE: "0",
    },
  };
}

function run(
  sb: Sandbox,
  script: string,
  args: string[],
  extraEnv: Record<string, string> = {},
) {
  const result = spawnSync("bash", [scriptPath(script), ...args], {
    encoding: "utf8",
    env: { ...sb.env, ...extraEnv } as unknown as NodeJS.ProcessEnv,
  });
  return { status: result.status, output: result.stdout + result.stderr };
}

const read = (path: string): string | null =>
  existsSync(path) ? readFileSync(path, "utf8") : null;
const calls = (sb: Sandbox) => read(join(sb.stub, "calls.log")) ?? "";
const current = (sb: Sandbox) =>
  read(join(sb.state, "current"))?.trim() ?? null;
const running = (sb: Sandbox) => read(join(sb.stub, "running"));

const SNAPSHOT = /^\d{8}T\d{6}Z-[0-9a-f]{40}\.db$/;
const snapshotDir = (sb: Sandbox) => join(sb.data, "pre-deploy");
/** Everything in the snapshot folder, by name, with its content. */
const snapshots = (sb: Sandbox): [string, string][] =>
  readdirSync(snapshotDir(sb))
    .sort()
    .map((name) => [name, readFileSync(join(snapshotDir(sb), name), "utf8")]);

/** A release already live: recorded as current and answering health. */
function deployedAlready(sb: Sandbox, sha: string) {
  writeFileSync(join(sb.state, "current"), `${sha}\n`);
  writeFileSync(join(sb.stub, "running"), sha);
}

afterEach(() => {
  for (const dir of sandboxes.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

const BAD_SHAS: [string, string][] = [
  ["empty", ""],
  ["not hex", "x".repeat(40)],
  ["uppercase", "A".repeat(40)],
  ["39 characters", "a".repeat(39)],
  ["41 characters", "a".repeat(41)],
  ["a shell command", "id"],
  ["a SHA followed by a command", `${SHA_A}; id`],
];

describe.skipIf(!haveTools)("picnic-apply", { timeout: 30_000 }, () => {
  let sb: Sandbox;
  beforeEach(() => {
    sb = makeSandbox();
  });

  const apply = (sha: string, extraEnv: Record<string, string> = {}) =>
    run(sb, "picnic-apply.sh", [sha], extraEnv);

  it.each(BAD_SHAS)("refuses %s without touching docker", (_name, arg) => {
    const { status, output } = apply(arg);

    expect(status).toBe(1);
    expect(output).toContain("40-character");
    expect(calls(sb)).toBe("");
  });

  it.each([
    ["the team is empty", `ACCESS_TEAM=\nACCESS_AUD=abc\n`],
    ["the audience is empty", `ACCESS_TEAM=test-team\nACCESS_AUD=\n`],
    ["a value is only quotes", `ACCESS_TEAM=""\nACCESS_AUD=abc\n`],
    ["the lines are missing", `PICNIC_UID=1\n`],
  ])("changes nothing when %s", (_name, settings) => {
    deployedAlready(sb, SHA_A);
    writeFileSync(join(sb.data, "picnic.db"), "");
    writeFileSync(join(sb.root, "compose.env"), settings);

    const { status, output } = apply(SHA_B);

    expect(status).toBe(1);
    expect(output).toContain("is empty");
    expect(calls(sb)).toBe("");
    expect(readdirSync(sb.data)).toEqual(["picnic.db"]);
    expect(current(sb)).toBe(SHA_A);
  });

  it.each([
    ["the image cannot be pulled", "fail-pull"],
    ["the snapshot fails", "fail-sqlite"],
    ["the migration fails", "fail-migrate"],
  ])("leaves the running app alone when %s", (_name, flag) => {
    deployedAlready(sb, SHA_A);
    writeFileSync(join(sb.data, "picnic.db"), "");
    writeFileSync(join(sb.stub, flag), "");

    const { status } = apply(SHA_B);

    expect(status).toBe(1);
    expect(calls(sb)).not.toContain("up -d");
    expect(calls(sb)).not.toContain("stop app");
    expect(running(sb)).toBe(SHA_A);
    expect(current(sb)).toBe(SHA_A);
  });

  it("rolls back to the previous release and exits 1 when the new image is unhealthy", () => {
    deployedAlready(sb, SHA_A);
    writeFileSync(join(sb.stub, "unhealthy"), SHA_B);

    const { status, output } = apply(SHA_B);

    expect(status).toBe(1);
    expect(output).toContain("rolled back, healthy");
    expect(running(sb)).toBe(SHA_A);
    expect(current(sb)).toBe(SHA_A);
  });

  it("stops the app on a first deploy that never becomes healthy", () => {
    writeFileSync(join(sb.stub, "unhealthy"), SHA_B);

    const { status, output } = apply(SHA_B);

    expect(status).toBe(1);
    expect(output).toContain("no previous release");
    expect(running(sb)).toBeNull();
    expect(current(sb)).toBeNull();
  });

  it("snapshots, migrates, records the release and prunes old images", () => {
    deployedAlready(sb, SHA_A);
    writeFileSync(join(sb.data, "picnic.db"), "");
    writeFileSync(
      join(sb.stub, "images"),
      `${IMAGE}:${SHA_A}\n${IMAGE}:${SHA_B}\n`,
    );

    const { status, output } = apply(SHA_B);

    expect(status).toBe(0);
    expect(output).toContain(`done: running ${SHA_B}`);
    expect(current(sb)).toBe(SHA_B);
    expect(running(sb)).toBe(SHA_B);
    expect(snapshots(sb)).toEqual([
      [expect.stringMatching(SNAPSHOT), expect.any(String)],
    ]);
    expect(snapshots(sb)[0][0]).toContain(SHA_B);
    const log = calls(sb);
    expect(log).toContain("runuser -u picnic -- sqlite3");
    expect(log.indexOf("VACUUM INTO")).toBeLessThan(
      log.indexOf("run --rm -T migrate"),
    );
    expect(log).toContain(
      "curl -fsS --max-time 3 http://127.0.0.1:8792/api/health",
    );
    expect(log).toContain(`rmi ${IMAGE}:${SHA_A}`);
    expect(log).not.toContain(`rmi ${IMAGE}:${SHA_B}`);
  });

  it("takes no snapshot before the database exists", () => {
    const { status } = apply(SHA_B);

    expect(status).toBe(0);
    expect(calls(sb)).not.toContain("sqlite3");
    expect(current(sb)).toBe(SHA_B);
  });

  it("keeps the copy from before a release when the release is retried", () => {
    deployedAlready(sb, SHA_A);
    writeFileSync(join(sb.data, "picnic.db"), "before");
    writeFileSync(join(sb.stub, "unhealthy"), SHA_B);
    expect(apply(SHA_B).output).toContain("rolled back, healthy");
    const [first] = snapshots(sb);

    expect(apply(SHA_B).status).toBe(1);

    expect(first[1]).toBe("before");
    expect(snapshots(sb)).toEqual([
      first,
      [expect.stringMatching(SNAPSHOT), "before migrated\n"],
    ]);
  });

  it("never gives two snapshots in the same second the same stamp", () => {
    writeFileSync(join(sb.data, "picnic.db"), "live");
    mkdirSync(snapshotDir(sb));
    const taken = `20261231T221500Z-${SHA_B}.db`;
    writeFileSync(join(snapshotDir(sb), taken), "older");
    writeFileSync(
      join(sb.stub, "stamps"),
      "20261231T221500Z\n20261231T221501Z\n",
    );

    expect(apply(SHA_B).status).toBe(0);

    expect(snapshots(sb)).toEqual([
      [taken, "older"],
      [`20261231T221501Z-${SHA_B}.db`, "live"],
    ]);
  });

  it("clears partial snapshots a killed run left, and no other file", () => {
    writeFileSync(join(sb.data, "picnic.db"), "live");
    mkdirSync(snapshotDir(sb));
    const stale = `20260101T000000Z-${SHA_A}.db.partial`;
    const others = ["notes.partial", `${SHA_A}.db.partial`];
    for (const name of [stale, ...others]) {
      writeFileSync(join(snapshotDir(sb), name), "half");
    }

    expect(apply(SHA_B).status).toBe(0);

    const left = readdirSync(snapshotDir(sb));
    expect(left).not.toContain(stale);
    expect(left).toEqual(expect.arrayContaining(others));
  });

  it("keeps every older snapshot, and no partial one, when VACUUM fails", () => {
    writeFileSync(join(sb.data, "picnic.db"), "before");
    expect(apply(SHA_B).status).toBe(0);
    const before = snapshots(sb);
    writeFileSync(join(sb.stub, "fail-sqlite"), "");

    const { status, output } = apply(SHA_B);

    expect(status).toBe(1);
    expect(output).toContain("snapshot failed");
    expect(snapshots(sb)).toEqual(before);
  });

  it("keeps the newest ten snapshots by name, and leaves other files alone", () => {
    writeFileSync(join(sb.data, "picnic.db"), "live");
    mkdirSync(snapshotDir(sb));
    const old = Array.from(
      { length: 12 },
      (_, i) => `202601${String(i + 1).padStart(2, "0")}T000000Z-${SHA_A}.db`,
    );
    // Modification times run the other way from the names.
    old.forEach((name, i) => {
      writeFileSync(join(snapshotDir(sb), name), "");
      const when = new Date(Date.UTC(2026, 0, 20 - i));
      utimesSync(join(snapshotDir(sb), name), when, when);
    });
    const others = [
      "notes.txt",
      "kept-by-hand.db",
      `${SHA_A}.db`,
      `20250101T000000Z-${SHA_A}.db.bak`,
    ];
    for (const name of others) writeFileSync(join(snapshotDir(sb), name), "");

    expect(apply(SHA_B).status).toBe(0);

    const left = readdirSync(snapshotDir(sb));
    const added = left.filter((n) => ![...old, ...others].includes(n));
    expect(added).toEqual([expect.stringMatching(SNAPSHOT)]);
    expect(left.sort()).toEqual([...old.slice(3), ...others, ...added].sort());
  });

  it("warns when an installed file lags the clone, and skips sources reached through a symlink", () => {
    const repo = join(sb.root, "repo");
    const elsewhere = join(sb.root, "elsewhere");
    const sbin = join(sb.root, "sbin");
    for (const dir of [repo, elsewhere, sbin]) mkdirSync(dir);
    writeFileSync(join(repo, "compose.yaml"), "name: newer\n");
    writeFileSync(join(elsewhere, "picnic-health.sh"), "#!/bin/sh\n");
    symlinkSync(elsewhere, join(repo, "deploy"));
    writeFileSync(join(sbin, "picnic-health"), "installed\n");

    const { status, output } = apply(SHA_B, {
      REPO: repo,
      SBIN_DIR: sbin,
      UNIT_DIR: sbin,
    });

    expect(status).toBe(0);
    expect(output).toContain("differs from compose.yaml");
    expect(output).not.toContain("differs from deploy/");
  });
});

// One health check. The curl stub answers 200 while the `running` file exists
// and fails otherwise; `locked-*` run it while another process holds apply.lock,
// as a deploy would.
type HealthStep = "ok" | "fail" | "locked-ok" | "locked-fail";

describe.skipIf(!haveTools)("picnic-health", { timeout: 30_000 }, () => {
  let sb: Sandbox;
  beforeEach(() => {
    sb = makeSandbox();
    deployedAlready(sb, SHA_A);
  });

  const check = () => run(sb, "picnic-health.sh", []);
  const alerts = () =>
    calls(sb)
      .split("\n")
      .filter((line) => line.includes("host-alert@"));
  const countFile = () => join(sb.state, "health-failures");

  async function step(name: HealthStep) {
    if (name.endsWith("ok")) writeFileSync(join(sb.stub, "running"), SHA_A);
    else rmSync(join(sb.stub, "running"), { force: true });
    if (!name.startsWith("locked")) return check();

    const holder = spawn(
      "bash",
      [
        "-c",
        'exec 9>"$1"; flock -x 9; echo held; exec sleep 30',
        "holder",
        join(sb.state, "apply.lock"),
      ],
      { stdio: ["ignore", "pipe", "ignore"] },
    );
    try {
      await new Promise((resolve) => holder.stdout.once("data", resolve));
      return check();
    } finally {
      const closed = new Promise((resolve) => holder.once("close", resolve));
      holder.kill();
      await closed;
    }
  }

  it.each<[string, HealthStep[], number]>([
    ["no alert on the first failed check", ["fail"], 0],
    ["no alert on the second", ["fail", "fail"], 0],
    ["one alert on the third consecutive failure", ["fail", "fail", "fail"], 1],
    [
      "no repeat alert on the fourth and fifth",
      ["fail", "fail", "fail", "fail", "fail"],
      1,
    ],
    [
      "a success in between resets the count",
      ["fail", "fail", "ok", "fail"],
      0,
    ],
    [
      "a new outage after a recovery alerts again",
      ["fail", "fail", "fail", "ok", "fail", "fail", "fail"],
      2,
    ],
    [
      "failures while the lock is held neither count nor reset",
      ["fail", "locked-fail", "fail", "locked-fail", "fail"],
      1,
    ],
    [
      "locked failures alone never alert",
      ["locked-fail", "locked-fail", "locked-fail", "locked-fail"],
      0,
    ],
    [
      "a success while the lock is held still resets the count",
      ["fail", "fail", "locked-ok", "fail"],
      0,
    ],
  ])("%s", async (_name, sequence, expected) => {
    for (const name of sequence) expect((await step(name)).status).toBe(0);

    expect(alerts()).toHaveLength(expected);
  });

  it("checks nothing until a deploy has succeeded", async () => {
    rmSync(join(sb.state, "current"));

    for (const name of ["fail", "fail", "fail"] as const) await step(name);

    expect(calls(sb)).toBe("");
    expect(readdirSync(sb.state)).toEqual([]);
  });

  it("asks the loopback port, with a 10 second limit", async () => {
    await step("ok");

    expect(calls(sb)).toContain(
      "curl -fsS --max-time 10 -o /dev/null http://127.0.0.1:8792/api/health",
    );
  });

  it("starts the alert instance without blocking, and logs the recovery", async () => {
    for (const name of ["fail", "fail", "fail"] as const) await step(name);
    const { output } = await step("ok");

    expect(alerts()).toEqual([
      "systemctl start --no-block host-alert@attention:picnic-health.service.service",
    ]);
    expect(output).toContain("recovered after 3 failed checks");
    expect(existsSync(countFile())).toBe(false);
  });

  it("treats a corrupt state file as zero failures", async () => {
    writeFileSync(countFile(), "not a number");

    await step("fail");
    await step("fail");
    expect(alerts()).toEqual([]);
    await step("fail");
    expect(alerts()).toHaveLength(1);
  });

  it("never fails the unit when the alert cannot start", async () => {
    writeFileSync(join(sb.stub, "fail-systemctl"), "");
    await step("fail");
    await step("fail");
    const { status, output } = await step("fail");

    expect(status).toBe(0);
    expect(output).toContain("could not start the alert");
  });

  it("leaves no temporary files behind", async () => {
    for (const name of ["fail", "fail", "ok", "fail"] as const) {
      await step(name);
    }

    // apply.lock is the script's own probe file.
    expect(readdirSync(sb.state).sort()).toEqual([
      "apply.lock",
      "current",
      "health-failures",
    ]);
  });
});

describe.skipIf(!haveTools)("picnic-deploy", { timeout: 30_000 }, () => {
  let sb: Sandbox;
  let clone: string;
  let sideSha: string;
  let shaMain: string;

  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      "git",
      [
        "-c",
        "user.name=test",
        "-c",
        "user.email=test@example.com",
        "-c",
        "commit.gpgsign=false",
        ...args,
      ],
      { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
    ).trim();

  // A real origin whose `main` is at shaMain, and a side branch the clone also holds.
  beforeEach(() => {
    sb = makeSandbox();
    const origin = join(sb.root, "origin.git");
    const work = join(sb.root, "work");
    clone = join(sb.root, "srv");
    git(sb.root, "init", "--bare", "-b", "main", origin);
    git(sb.root, "init", "-b", "main", work);
    git(work, "commit", "--allow-empty", "-m", "first");
    git(work, "remote", "add", "origin", origin);
    git(work, "push", "origin", "main");
    git(work, "checkout", "-b", "side");
    git(work, "commit", "--allow-empty", "-m", "side");
    sideSha = git(work, "rev-parse", "HEAD");
    git(work, "push", "origin", "side");
    git(work, "checkout", "main");
    git(sb.root, "clone", "--quiet", origin, clone);
    // main moves after the clone was made: the script has to fetch it.
    git(work, "commit", "--allow-empty", "-m", "second");
    git(work, "push", "origin", "main");
    shaMain = git(work, "rev-parse", "HEAD");
    sb.env.REPO = clone;
    sb.env.APPLY = scriptPath("picnic-apply.sh");
    // About a dozen git spawns, which can pass the 10s hook default under load.
  }, 60_000);

  const deploy = (sha: string, extra: Record<string, string> = {}) =>
    run(sb, "picnic-deploy.sh", [], { SSH_ORIGINAL_COMMAND: sha, ...extra });

  it.each(BAD_SHAS)("refuses %s", (_name, arg) => {
    const { status, output } = deploy(arg);

    expect(status).toBe(1);
    expect(output).toContain("40-character");
    expect(calls(sb)).toBe("");
  });

  it("refuses a SHA the repo does not have", () => {
    const { status, output } = deploy("0".repeat(40));

    expect(status).toBe(1);
    expect(output).toContain("commit not found");
    expect(calls(sb)).not.toContain("sudo");
  });

  it("refuses a SHA that is in the clone but not on main", () => {
    const { status, output } = deploy(sideSha);

    expect(status).toBe(1);
    expect(output).toContain("not on origin/main");
    expect(calls(sb)).not.toContain("sudo");
  });

  it("fetches main, checks the commit out detached and hands it to apply", () => {
    sb.env.APPLY = join(sb.root, "bin", "apply");

    const { status } = deploy(shaMain);

    expect(status).toBe(0);
    expect(calls(sb)).toContain(`sudo -n ${sb.env.APPLY} ${shaMain}`);
    expect(calls(sb)).toContain(`apply ${shaMain}`);
    expect(git(clone, "rev-parse", "HEAD")).toBe(shaMain);
    expect(git(clone, "branch", "--show-current")).toBe("");
  });

  it("ignores a git config file in the service user's home, even one inside the clone", () => {
    const marker = join(sb.root, "fsmonitor-ran");
    writeFileSync(
      join(clone, ".gitconfig"),
      `[core]\n\tfsmonitor = touch ${marker}; echo\n`,
    );
    sb.env.APPLY = join(sb.root, "bin", "apply");

    const { status } = deploy(shaMain, { HOME: clone });

    expect(status).toBe(0);
    expect(existsSync(marker)).toBe(false);
  });

  it("exits with the failure status of apply", () => {
    sb.env.APPLY = join(sb.root, "bin", "apply");
    writeFileSync(join(sb.stub, "apply-status"), "1");

    expect(deploy(shaMain).status).toBe(1);
  });

  it("deploys end to end: the new release is running and recorded", () => {
    const { status, output } = deploy(shaMain);

    expect(status).toBe(0);
    expect(output).toContain(`done: running ${shaMain}`);
    expect(current(sb)).toBe(shaMain);
    expect(running(sb)).toBe(shaMain);
  });
});
