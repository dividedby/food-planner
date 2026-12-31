import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

// Runs picnic-restore.sh on real SQLite files. docker, runuser and the deploy
// command are stubs; the other stubs run the real program unless a test asks one
// step to fail or to be hit by a signal.

const which = (tool: string) =>
  spawnSync("sh", ["-c", `command -v ${tool}`], {
    encoding: "utf8",
  }).stdout.trim();
const haveTools = ["bash", "flock", "sqlite3"].every((tool) => which(tool));

const SCRIPT = fileURLToPath(
  new URL("../../deploy/picnic-restore.sh", import.meta.url),
);
const SHA = "a".repeat(40);
const FILES = ["picnic.db", "picnic.db-wal", "picnic.db-shm"];
const OLD_ROWS = ["live", "only-in-wal"];

// wrap <step> <command...>: at-<step> in the stub folder says what goes wrong.
const WRAP = String.raw`#!/usr/bin/env bash
step=$1
shift
mode="" sig=""
if [[ -r $STUB_DIR/at-$step ]]; then
  read -r mode sig <"$STUB_DIR/at-$step"
  [[ $mode == always-fail ]] || rm -f "$STUB_DIR/at-$step"
fi
# To the script's process group, as Ctrl-C does.
send() { kill -"$sig" -- "-$(cat "$STUB_DIR/pgid")"; }
case $mode in
hook) bash "$STUB_DIR/hook" ;;
fail | always-fail)
  echo "stub: $step failed" >&2
  exit 1
  ;;
signal-before) send ;;
signal-after)
  "$@"
  send
  exit 0
  ;;
signal-survived)
  # The command handles the signal and exits 0, as docker can.
  trap '' HUP INT TERM
  "$@"
  send
  exit 0
  ;;
esac
exec "$@"
`;

function stubs(): Record<string, string> {
  const real = (tool: string) => which(tool);
  return {
    wrap: WRAP,
    runuser: `#!/usr/bin/env bash
echo "runuser $*" >>"$STUB_DIR/calls.log"
shift 3
exec "$@"
`,
    docker: `#!/usr/bin/env bash
echo "docker IMAGE_TAG=$IMAGE_TAG $*" >>"$STUB_DIR/calls.log"
case "$*" in
*" stop app"*) : >"$STUB_DIR/stop-called"; exec wrap stop rm -f "$STUB_DIR/running" ;;
*" start app"*) exec wrap start cp "$STUB_DIR/release" "$STUB_DIR/running" ;;
*" ps -q "*)
  step=ps
  [[ -e $STUB_DIR/stop-called ]] && step=confirm
  exec wrap $step sh -c '[ ! -e "$STUB_DIR/running" ] || echo container' ;;
esac
`,
    // Stands in for picnic-deploy. Records whether the lock was free for it.
    redeploy: `#!/usr/bin/env bash
echo "redeploy $*" >>"$STUB_DIR/calls.log"
flock -n "$STATE_DIR/apply.lock" true && : >"$STUB_DIR/lock-was-free"
exec wrap deploy cp "$STUB_DIR/release" "$STUB_DIR/running"
`,
    tee: `#!/usr/bin/env bash
exec wrap copy ${real("tee")} "$@"
`,
    sqlite3: `#!/usr/bin/env bash
[[ $2 == *integrity_check* ]] && exec wrap check ${real("sqlite3")} "$@"
exec ${real("sqlite3")} "$@"
`,
    flock: `#!/usr/bin/env bash
[[ $1 == -w ]] && exec wrap lock ${real("flock")} "$@"
exec ${real("flock")} "$@"
`,
    mkdir: `#!/usr/bin/env bash
[[ \${!#} == */restore-aside-* ]] && exec wrap mkdir ${real("mkdir")} "$@"
exec ${real("mkdir")} "$@"
`,
    mv: `#!/usr/bin/env bash
from=\${@: -2:1} to=\${!#}
[[ $to == */restore-aside-*/* ]] && exec wrap "aside-\${to##*/}" ${real("mv")} "$@"
[[ $from == */restore-aside-*/* ]] && exec wrap putback ${real("mv")} "$@"
[[ $from == */restore-new-* ]] && exec wrap swap ${real("mv")} "$@"
exec ${real("mv")} "$@"
`,
    // Gives the stamps listed in the stub folder, one per call.
    date: `#!/usr/bin/env bash
if [[ $* == "-u +%Y%m%dT%H%M%SZ" && -s $STUB_DIR/stamps ]]; then
  head -n1 "$STUB_DIR/stamps"
  sed 1d "$STUB_DIR/stamps" >"$STUB_DIR/stamps.rest"
  ${real("mv")} "$STUB_DIR/stamps.rest" "$STUB_DIR/stamps"
else
  exec ${real("date")} "$@"
fi
`,
  };
}

interface Sandbox {
  root: string;
  stub: string;
  data: string;
  state: string;
  source: string;
  env: NodeJS.ProcessEnv;
}

let sb: Sandbox;

function makeDb(path: string, values: string[]) {
  const db = new Database(path);
  db.exec("CREATE TABLE t (v TEXT)");
  const insert = db.prepare("INSERT INTO t VALUES (?)");
  for (const value of values) insert.run(value);
  db.close();
}

/** A live WAL database whose newest row is only in the -wal, as after a kill. */
function makeLiveDb(dir: string, scratch: string) {
  const path = join(scratch, "open.db");
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("wal_autocheckpoint = 0");
  db.exec("CREATE TABLE t (v TEXT); INSERT INTO t VALUES ('live')");
  db.pragma("wal_checkpoint(TRUNCATE)");
  db.exec("INSERT INTO t VALUES ('only-in-wal')");
  for (const name of FILES) {
    copyFileSync(path + name.slice("picnic.db".length), join(dir, name));
  }
  db.close();
}

/** Reads a database and its -wal from a copy, so reading changes nothing. */
function rows(path: string): string[] {
  const copy = mkdtempSync(join(sb.root, "read-"));
  copyFileSync(path, join(copy, "db"));
  if (existsSync(`${path}-wal`)) {
    copyFileSync(`${path}-wal`, join(copy, "db-wal"));
  }
  const db = new Database(join(copy, "db"));
  try {
    return db
      .prepare("SELECT v FROM t ORDER BY rowid")
      .pluck()
      .all() as string[];
  } finally {
    db.close();
  }
}

beforeEach(() => {
  if (!haveTools) return;
  const root = mkdtempSync(join(tmpdir(), "picnic-restore-test-"));
  const [bin, stub, data, state, backups] = [
    "bin",
    "stub",
    "data",
    "state",
    "backups",
  ].map((name) => {
    mkdirSync(join(root, name));
    return join(root, name);
  });
  for (const [name, body] of Object.entries(stubs())) {
    writeFileSync(join(bin, name), body, { mode: 0o755 });
  }
  writeFileSync(join(root, "compose.yaml"), "name: picnic\n");
  writeFileSync(join(root, "compose.env"), "ACCESS_TEAM=test-team\n");
  writeFileSync(join(state, "current"), `${SHA}\n`);
  writeFileSync(join(stub, "release"), SHA);
  writeFileSync(join(stub, "running"), SHA);
  makeLiveDb(data, root);
  const source = join(backups, "backup.db");
  makeDb(source, ["snapshot"]);
  sb = {
    root,
    stub,
    data,
    state,
    source,
    env: {
      PATH: `${bin}:${process.env.PATH}`,
      HOME: root,
      STUB_DIR: stub,
      COMPOSE_FILE: join(root, "compose.yaml"),
      ENV_FILE: join(root, "compose.env"),
      STATE_DIR: state,
      DATA_DIR: data,
      DEPLOY: join(bin, "redeploy"),
      RESTORE_UID: "0",
    } as unknown as NodeJS.ProcessEnv,
  };
});

afterEach(() => {
  if (haveTools) rmSync(sb.root, { recursive: true, force: true });
});

/** Runs the script in a process group of its own, so signals stay inside it. */
function restore(args = [sb.source], env: Record<string, string> = {}) {
  const child = spawn(
    "bash",
    ["-c", 'echo $$ >"$STUB_DIR/pgid"; exec bash "$0" "$@"', SCRIPT, ...args],
    { detached: true, env: { ...sb.env, ...env } },
  );
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  return new Promise<{ status: number | null; output: string }>((resolve) => {
    child.on("close", (status) => resolve({ status, output }));
  });
}

const goWrong = (step: string, mode: string, signal = "INT") =>
  writeFileSync(join(sb.stub, `at-${step}`), `${mode} ${signal}\n`);
const read = (path: string) =>
  existsSync(path) ? readFileSync(path, "utf8") : "";
const calls = () => read(join(sb.stub, "calls.log"));
const running = () => read(join(sb.stub, "running")) || null;
const db = () => join(sb.data, "picnic.db");
const bytes = (dir: string) =>
  FILES.map((name) =>
    existsSync(join(dir, name)) ? readFileSync(join(dir, name)) : null,
  );
const listing = () => readdirSync(sb.data).sort();
const asideFolders = () =>
  listing().filter((name) => name.startsWith("restore-aside-"));
const oneAside = () => {
  const folders = asideFolders();
  expect(folders).toHaveLength(1);
  return join(sb.data, folders[0]);
};

/** The indented commands printed under `heading`, run as the operator would. */
function follow(output: string, heading: string) {
  const lines = output.split("\n");
  const start = lines.findIndex((line) => line.startsWith(heading));
  expect(start).toBeGreaterThanOrEqual(0);
  const commands: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (!line.startsWith("  ")) break;
    commands.push(line);
  }
  const result = spawnSync("bash", ["-c", commands.join("\n")], {
    encoding: "utf8",
    env: sb.env,
  });
  expect(result.status, result.stderr).toBe(0);
}

describe.skipIf(!haveTools)("picnic-restore", { timeout: 30_000 }, () => {
  it("starts from a database whose newest row is only in the -wal", () => {
    const main = join(sb.root, "main-file-only.db");
    copyFileSync(db(), main);

    expect(rows(main)).toEqual(["live"]);
    expect(rows(db())).toEqual(OLD_ROWS);
  });

  it("restores the file, keeps the old database and deploys the current release", async () => {
    const before = bytes(sb.data);

    const { status, output } = await restore();

    expect(status, output).toBe(0);
    expect(rows(db())).toEqual(["snapshot"]);
    const aside = oneAside();
    expect(bytes(aside)).toEqual(before);
    expect(rows(join(aside, "picnic.db"))).toEqual(OLD_ROWS);
    expect(listing()).toEqual(["picnic.db", asideFolders()[0]]);
    expect(output).toContain(aside);
    expect(running()).toBe(SHA);
    expect(calls()).toContain(`runuser -u picnic -- ${sb.env.DEPLOY} ${SHA}`);
    expect(calls()).toContain("runuser -u picnic -- tee");
    expect(existsSync(join(sb.stub, "lock-was-free"))).toBe(true);
  });

  it("replaces a damaged database, keeping it as it was", async () => {
    writeFileSync(db(), "not a database ".repeat(500));
    const before = bytes(sb.data);

    const { status, output } = await restore();

    expect(status, output).toBe(0);
    expect(rows(db())).toEqual(["snapshot"]);
    expect(bytes(oneAside())).toEqual(before);
  });

  const source = (content: string) => () => writeFileSync(sb.source, content);
  it.each<[string, string, () => unknown]>([
    ["someone who isn't root", "run as root", () => ({ RESTORE_UID: "1000" })],
    ["no argument", "usage:", () => []],
    ["two arguments", "usage:", () => [sb.source, sb.source]],
    ["a missing file", "missing or empty", () => [join(sb.root, "no.db")]],
    ["an empty file", "missing or empty", source("")],
    ["the live database", "is the live database", () => [db()]],
    [
      "a link to the live database",
      "is the live database",
      () => {
        symlinkSync(db(), join(sb.root, "link.db"));
        return [join(sb.root, "link.db")];
      },
    ],
    [
      "a file with a -wal beside it",
      "-wal file beside it",
      () => writeFileSync(`${sb.source}-wal`, "rows"),
    ],
    [
      "a host with nothing deployed",
      "no release is recorded",
      () => rmSync(join(sb.state, "current")),
    ],
    [
      "a leftover folder of the same name",
      "already exists",
      () => {
        writeFileSync(join(sb.stub, "stamps"), "20261231T221500Z\n");
        mkdirSync(join(sb.data, "restore-aside-20261231T221500Z"));
      },
    ],
    ["a file that is no database", "integrity check", source("x".repeat(9000))],
    [
      "a damaged database",
      "integrity check",
      () => {
        const file = new Database(sb.source);
        const insert = file.prepare("INSERT INTO t VALUES (?)");
        for (let i = 0; i < 200; i++) insert.run("x".repeat(500));
        file.close();
        const content = readFileSync(sb.source);
        content.fill(0xff, 4096 * 2, 4096 * 3);
        writeFileSync(sb.source, content);
      },
    ],
    [
      "a database with no tables",
      "has no tables",
      () => {
        rmSync(sb.source);
        const file = new Database(sb.source);
        file.exec("CREATE TABLE t (v); DROP TABLE t");
        file.close();
      },
    ],
  ])("refuses %s, touching nothing", async (_name, message, prepare) => {
    const prepared = prepare();
    const args = Array.isArray(prepared) ? (prepared as string[]) : undefined;
    const env = Array.isArray(prepared) ? {} : (prepared ?? {});
    const before = [listing(), bytes(sb.data)];

    const { status, output } = await restore(
      args,
      env as Record<string, string>,
    );

    expect(status).toBe(1);
    expect(output).toContain(message);
    expect(output).toContain("The database is as it was");
    expect(output).toContain("The app was not touched");
    expect([listing(), bytes(sb.data)]).toEqual(before);
    expect(calls()).not.toContain("docker");
    expect(running()).toBe(SHA);
  });

  const STEPS = [
    "copy",
    "check",
    "lock",
    "ps",
    "stop",
    "confirm",
    "mkdir",
    "aside-picnic.db",
    "aside-picnic.db-wal",
    "aside-picnic.db-shm",
    "swap",
  ];
  const MODES = ["fail", "signal-before", "signal-after", "signal-survived"];
  const cases = [
    ...STEPS.flatMap((step) => MODES.map((mode) => [step, mode, "INT"])),
    ...["stop", "aside-picnic.db", "swap"].flatMap((step) =>
      ["TERM", "HUP"].map((signal) => [step, "signal-after", signal]),
    ),
  ];

  it.each(cases)(
    "puts everything back when %s meets %s (%s)",
    async (step, mode, signal) => {
      const before = [listing(), bytes(sb.data)];
      goWrong(step, mode, signal);

      const { status, output } = await restore();

      expect(existsSync(join(sb.stub, `at-${step}`))).toBe(false);
      expect(status).not.toBe(0);
      expect([listing(), bytes(sb.data)]).toEqual(before);
      expect(rows(db())).toEqual(OLD_ROWS);
      expect(output).toContain("The database is as it was");
      expect(output).toMatch(/The app (is running|was not touched)/);
      expect(running()).toBe(SHA);
      expect(calls()).not.toContain("redeploy");
    },
  );

  it("deploys the release that is current once it holds the lock", async () => {
    const newer = "b".repeat(40);
    writeFileSync(
      join(sb.stub, "hook"),
      `echo ${newer} >"$STATE_DIR/current"\nprintf ${newer} >"$STUB_DIR/release"\n`,
    );
    goWrong("lock", "hook");

    const { status, output } = await restore();

    expect(status, output).toBe(0);
    expect(calls()).toContain(`${sb.env.DEPLOY} ${newer}`);
    expect(running()).toBe(newer);
  });

  it("leaves a stopped app stopped", async () => {
    rmSync(join(sb.stub, "running"));
    goWrong("swap", "fail");

    const { output } = await restore();

    expect(output).toContain("was not running before");
    expect(rows(db())).toEqual(OLD_ROWS);
    expect(running()).toBeNull();
    expect(calls()).not.toContain("start app");
  });

  it("leaves no database behind when there was none", async () => {
    for (const name of FILES) rmSync(join(sb.data, name));
    goWrong("swap", "signal-after");

    const { status } = await restore();

    expect(status).not.toBe(0);
    expect(listing()).toEqual([]);
  });

  it.each(["putback", "start"])(
    "is not cut short by a second signal during %s",
    async (step) => {
      const before = bytes(sb.data);
      goWrong("swap", "signal-after");
      goWrong(step, "signal-before");

      const { status, output } = await restore();

      expect(status).not.toBe(0);
      expect(existsSync(join(sb.stub, `at-${step}`))).toBe(false);
      expect(bytes(sb.data)).toEqual(before);
      expect(output).toContain("The app is running");
      expect(running()).toBe(SHA);
    },
  );

  it("says where the files are, and how to finish, when putting back fails", async () => {
    const before = bytes(sb.data);
    goWrong("swap", "fail");
    goWrong("putback", "always-fail");

    const { status, output } = await restore();

    expect(status).not.toBe(0);
    expect(output).toContain("Do NOT start the app");
    for (const name of FILES) {
      expect(output).toContain(`${oneAside()}/${name} (old`);
    }
    expect(running()).toBeNull();
    expect(calls()).not.toContain("start app");

    rmSync(join(sb.stub, "at-putback"));
    follow(output, "Finish by hand");
    expect(bytes(sb.data)).toEqual(before);
    expect(running()).toBe(SHA);
  });

  it("says the app is stopped, and how to start it, when it won't start", async () => {
    const before = bytes(sb.data);
    goWrong("swap", "fail");
    goWrong("start", "fail");

    const { output } = await restore();

    expect(output).toContain("The app is STOPPED");
    expect(bytes(sb.data)).toEqual(before);
    expect(running()).toBeNull();
    follow(output, "The app is STOPPED");
    expect(running()).toBe(SHA);
  });

  it.each(MODES)(
    "keeps the restored database when the deploy meets %s, with both ways out",
    async (mode) => {
      const before = bytes(sb.data);
      rmSync(join(sb.stub, "running"));
      goWrong("deploy", mode);

      const { status, output } = await restore();

      expect(status).not.toBe(0);
      expect(output).toContain("The restored database is in place");
      expect(output).toContain(
        running() ? "The app is running" : "The app is STOPPED",
      );
      expect(rows(db())).toEqual(["snapshot"]);
      expect(bytes(oneAside())).toEqual(before);

      follow(output, "To retry");
      expect(running()).toBe(SHA);
      expect(rows(db())).toEqual(["snapshot"]);

      follow(output, "To go back");
      expect(bytes(sb.data)).toEqual(before);
      expect(rows(db())).toEqual(OLD_ROWS);
      expect(running()).toBe(SHA);
    },
  );

  it.each(["swap", "deploy"])(
    "works when run again after %s failed",
    async (step) => {
      writeFileSync(
        join(sb.stub, "stamps"),
        "20261231T221500Z\n20261231T221501Z\n",
      );
      const before = bytes(sb.data);
      goWrong(step, "fail");
      expect((await restore()).status).not.toBe(0);

      const { status, output } = await restore();

      expect(status, output).toBe(0);
      expect(rows(db())).toEqual(["snapshot"]);
      expect(running()).toBe(SHA);
      // The first folder that exists still holds the original database.
      expect(bytes(join(sb.data, asideFolders()[0]))).toEqual(before);
    },
  );
});
