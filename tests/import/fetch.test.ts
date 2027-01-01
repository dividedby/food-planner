// fetchPage against real servers on loopback. The resolver is faked and the
// transport only swaps the port, and each checked public address for loopback,
// so the real lookup, agent, signal, TLS and streams all run. Nothing here
// reaches the internet.

import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import type { LookupAddress } from "node:dns";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import http, { type IncomingMessage, type ServerResponse } from "node:http";
import https from "node:https";
import type { AddressInfo, LookupFunction } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { fetchPage, type FetchDeps } from "@/lib/import/fetch";

type Handler = (req: IncomingMessage, res: ServerResponse) => void;

const HTML = { "content-type": "text/html" };
const PAGE = "<p>Moon soup</p>";
const PUBLIC: LookupAddress = { address: "1.1.1.1", family: 4 };

const requests: IncomingMessage[] = [];
const names: string[] = [];
let handle: Handler;
let dir: string;
let certificate: string;
let server: http.Server;
let secure: https.Server;

const serve: Handler = (req, res) => {
  requests.push(req);
  handle(req, res);
};

const page =
  (
    body: string | Buffer = PAGE,
    headers: Record<string, string> = {},
    status = 200,
  ): Handler =>
  (_req, res) => {
    res.writeHead(status, { ...HTML, ...headers });
    res.end(body);
  };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), "picnic-tls-"));
  const key = path.join(dir, "key.pem");
  const cert = path.join(dir, "cert.pem");
  // Made on the spot, so no private key sits in the repo.
  execFileSync(
    "openssl",
    [
      ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2"],
      ["-keyout", key, "-out", cert, "-subj", "/CN=pin.invalid"],
      ["-addext", "subjectAltName=DNS:pin.invalid"],
    ].flat(),
    { stdio: "ignore" },
  );
  certificate = readFileSync(cert, "utf8");
  server = http.createServer(serve).listen(0, "127.0.0.1");
  secure = https
    .createServer({ key: readFileSync(key), cert: certificate }, serve)
    .listen(0, "127.0.0.1");
  await Promise.all([once(server, "listening"), once(secure, "listening")]);
});

afterAll(() => {
  server.close();
  secure.close();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(() => {
  requests.length = 0;
  names.length = 0;
  handle = page();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  server.closeAllConnections();
  secure.closeAllConnections();
  vi.restoreAllMocks();
});

// Every answer becomes loopback, so no socket here can leave the machine.
const loopback = ({ family }: LookupAddress): LookupAddress => ({
  address: family === 6 ? "::1" : "127.0.0.1",
  family,
});

/** What the pinned lookup handed Node, and how Node asked. */
type Looked = { all?: boolean; answered: unknown };

function transport(looked: Looked[] = [], autoSelectFamily?: boolean) {
  return vi.fn<FetchDeps["request"]>((url, options) => {
    const tls = url.protocol === "https:";
    const pinned = options.lookup as LookupFunction;
    const lookup: LookupFunction = (hostname, asked, callback) => {
      pinned(hostname, asked, (error, answer, family) => {
        looked.push({ all: asked.all, answered: answer });
        if (Array.isArray(answer)) {
          // Only IPv4 servers listen, so an ::1 answer falls through.
          callback(error, answer.map(loopback));
        } else {
          callback(
            error,
            loopback({ address: answer, family: family! }).address,
            family,
          );
        }
      });
    };
    const { port } = (tls ? secure : server).address() as AddressInfo;
    return (tls ? https : http).request(url, {
      ...options,
      port,
      lookup,
      ...(autoSelectFamily !== undefined && { autoSelectFamily }),
      ...(tls && { ca: certificate }),
    });
  });
}

const resolver = (...answers: LookupAddress[]) =>
  vi.fn(async (hostname: string) => {
    names.push(hostname);
    return answers.length ? answers : [PUBLIC];
  });

const get = (
  address = "http://pin.invalid/soup",
  deps: Partial<FetchDeps> = {},
) =>
  fetchPage(address, {
    resolve: resolver(),
    request: transport(),
    ...deps,
  });

const failure = (reason: string) => ({ ok: false, reason });

describe("a page", () => {
  it("comes back with its final address, asking for nothing else", async () => {
    const html = '<img src="/pear.png"><script src="/a.js"></script>';
    handle = page(html);

    expect(await get("http://pin.invalid/soup?bowls=2")).toEqual({
      ok: true,
      html,
      finalUrl: "http://pin.invalid/soup?bowls=2",
    });
    expect(requests).toHaveLength(1);
  });

  it("is asked for with our headers and nothing else", async () => {
    handle = (req, res) =>
      req.url === "/soup"
        ? page("", { location: "/stew", "set-cookie": "id=1" }, 302)(req, res)
        : page()(req, res);

    await get();

    expect(requests).toHaveLength(2);
    for (const request of requests) {
      expect(request.headers).toEqual({
        host: expect.stringMatching(/^pin\.invalid:\d+$/),
        "user-agent": "Picnic/0.1 (household recipe app)",
        accept: "text/html,application/xhtml+xml",
        "accept-encoding": "gzip, br",
        "accept-language": "en-US,en;q=0.9",
        connection: "close",
      });
    }
  });

  it.each([
    ["gzip", gzipSync(PAGE)],
    ["x-gzip", gzipSync(PAGE)],
    ["GZIP", gzipSync(PAGE)],
    ["br", brotliCompressSync(PAGE)],
    ["identity", Buffer.from(PAGE)],
  ])("is read when sent as %s", async (encoding, body) => {
    handle = page(body, { "content-encoding": encoding });

    expect(await get()).toMatchObject({ ok: true, html: PAGE });
  });

  it.each(["gzip, br", "deflate", "zstd"])(
    "is refused when sent as %s",
    async (encoding) => {
      handle = page(gzipSync(PAGE), { "content-encoding": encoding });

      expect(await get()).toEqual(failure("not-a-page"));
    },
  );

  it("isn't read from broken gzip", async () => {
    handle = page(PAGE, { "content-encoding": "gzip" });

    expect(await get()).toEqual(failure("not-a-page"));
  });

  it.each([
    ["TEXT/HTML; charset=utf-8", true],
    ["application/xhtml+xml", true],
    ["text/plain", false],
    ["application/pdf", false],
    ["", false],
  ])("of type %j is read: %s", async (type, read) => {
    handle = page(PAGE, { "content-type": type });

    expect((await get()).ok).toBe(read);
  });

  const latin = Buffer.from("crème", "latin1");
  const meta = (tag: string) => Buffer.concat([Buffer.from(tag), latin]);

  it.each([
    ["the header", "text/html; charset=windows-1252", latin],
    ["a meta charset", "text/html", meta('<meta charset="iso-8859-1">')],
    [
      "a meta content type",
      "text/html",
      meta(
        '<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">',
      ),
    ],
    ["UTF-8 by default", "text/html", Buffer.from("crème")],
    [
      "UTF-8 for an unknown name",
      "text/html; charset=moon-9",
      Buffer.from("crème"),
    ],
  ])("takes its charset from %s", async (_from, type, body) => {
    handle = page(body, { "content-type": type });

    const got = await get();

    expect(got.ok && got.html.endsWith("crème")).toBe(true);
  });
});

describe("a refusal or failure", () => {
  it.each([
    [401, "refused"],
    [403, "refused"],
    [429, "refused"],
    [451, "refused"],
    [402, "paid"],
    [404, "gone"],
    [410, "gone"],
    [500, "unreachable"],
    [503, "unreachable"],
    [204, "not-a-page"],
    [418, "not-a-page"],
    [302, "not-a-page"],
  ])("status %i is %s, asked once", async (status, reason) => {
    handle = page(PAGE, {}, status);

    expect(await get()).toEqual(failure(reason));
    expect(requests).toHaveLength(1);
  });

  it("is unreachable when the name doesn't resolve", async () => {
    const resolve = async () => {
      throw Object.assign(new Error("nope"), { code: "ENOTFOUND" });
    };

    expect(await get(undefined, { resolve })).toEqual(failure("unreachable"));
    expect(await get(undefined, { resolve: async () => [] })).toEqual(
      failure("unreachable"),
    );
  });

  it("is unreachable when the connection drops part way", async () => {
    handle = (_req, res) => {
      res.writeHead(200, { ...HTML, "content-length": "100" });
      res.write("<p>", () => res.destroy());
    };

    expect(await get()).toEqual(failure("unreachable"));
  });

  it("logs the hostname and a reason, never the address or page", async () => {
    const warn = vi.mocked(console.warn);
    handle = page("secret page text", {}, 403);

    await get("http://pin.invalid/private-path?token=abc");
    await get("http://user:hunter2@pin.invalid/private-path");
    await get("not a link with secret words");

    expect(warn.mock.calls).toEqual([
      ["import:", "refused", "pin.invalid"],
      ["import:", "not-allowed", "pin.invalid"],
      ["import:", "not-a-link", ""],
    ]);
  });
});

describe("redirects", () => {
  const to = (location: string) => page("", { location }, 301);
  const hops =
    (count: number): Handler =>
    (req, res) => {
      const at = Number(req.url!.slice(1)) || 0;
      (at < count ? to(`/${at + 1}`) : page())(req, res);
    };

  it("are followed five times, checking each hop", async () => {
    handle = hops(5);

    expect(await get("http://pin.invalid/0")).toMatchObject({
      ok: true,
      finalUrl: "http://pin.invalid/5",
    });
    expect(names).toHaveLength(6);
  });

  it("are given up on after five", async () => {
    handle = hops(Infinity);

    expect(await get()).toEqual(failure("redirects"));
    expect(requests).toHaveLength(6);
  });

  it.each([
    "http://127.0.0.1/",
    "http://[::1]/",
    "//169.254.169.254/latest",
    "http://pantry/",
    "http://pin.invalid:8080/",
    "ftp://pin.invalid/",
  ])("to %s are refused without a second request", async (location) => {
    handle = to(location);

    expect(await get()).toEqual(failure("not-allowed"));
    expect(requests).toHaveLength(1);
  });

  it("to a name with a private address are refused", async () => {
    handle = to("http://inside.invalid/");
    const resolve = async (hostname: string) =>
      hostname === "inside.invalid"
        ? [{ address: "10.0.0.5", family: 4 }]
        : [PUBLIC];

    expect(await get(undefined, { resolve })).toEqual(failure("not-allowed"));
    expect(requests).toHaveLength(1);
  });

  it("to a host the caller skips are never asked", async () => {
    handle = to("http://skip.invalid/stew");
    const resolve = resolver();
    const skip = (hostname: string) => hostname === "skip.invalid";

    expect(await get(undefined, { resolve, skip })).toEqual(failure("skipped"));
    expect(requests).toHaveLength(1);
    expect(names).toEqual(["pin.invalid"]);
  });

  it("from https to http are refused", async () => {
    handle = to("http://pin.invalid/plain");

    expect(await get("https://pin.invalid/")).toEqual(failure("not-allowed"));
    expect(requests).toHaveLength(1);
  });

  it("from http to https are followed", async () => {
    handle = (req, res) =>
      (req.url === "/old" ? to("https://pin.invalid/new") : page())(req, res);

    expect(await get("http://pin.invalid/old")).toMatchObject({
      finalUrl: "https://pin.invalid/new",
    });
  });
});

describe("the connection is pinned", () => {
  const second: LookupAddress = { address: "2606:4700::1", family: 6 };

  it.each([
    ["every address at once", undefined, true],
    ["one address", false, false],
  ])(
    "to the checked answers when Node asks for %s",
    async (_asks, autoSelectFamily, all) => {
      const looked: Looked[] = [];
      const resolve = resolver(PUBLIC);

      const got = await get(undefined, {
        resolve,
        request: transport(looked, autoSelectFamily),
      });

      expect(got.ok).toBe(true);
      expect(looked).toEqual([
        {
          all: all || undefined,
          answered: all ? [PUBLIC] : PUBLIC.address,
        },
      ]);
      expect(resolve).toHaveBeenCalledTimes(1);
    },
  );

  it("to exactly the list it resolved", async () => {
    const looked: Looked[] = [];
    const resolve = resolver(second, PUBLIC);

    const got = await get(undefined, { resolve, request: transport(looked) });

    expect(got.ok).toBe(true);
    expect(looked.map((l) => l.answered)).toEqual([[second, PUBLIC]]);
    expect(resolve).toHaveBeenCalledTimes(1);
  });

  it.each([
    { address: "127.0.0.1", family: 4 },
    { address: "::ffff:10.0.0.1", family: 6 },
  ])("and makes none when one answer is $address", async (answer) => {
    const request = transport();

    const got = await get(undefined, {
      resolve: resolver(PUBLIC, answer),
      request,
    });

    expect(got).toEqual(failure("not-allowed"));
    expect(request).not.toHaveBeenCalled();
  });

  it.each(["http://127.0.0.1/", "http://[::1]/", "http://127.1/"])(
    "and refuses %s, which Node would never look up",
    async (address) => {
      const request = transport();
      const resolve = resolver();

      expect(await get(address, { resolve, request })).toEqual(
        failure("not-allowed"),
      );
      expect(resolve).not.toHaveBeenCalled();
      expect(request).not.toHaveBeenCalled();
    },
  );

  it("and still sends the name, without its trailing dot", async () => {
    const got = await get("https://pin.invalid./soup");

    expect(got.ok).toBe(true);
    expect(names).toEqual(["pin.invalid"]);
    expect(requests[0].headers.host).toMatch(/^pin\.invalid:\d+$/);
    expect(requests[0].socket).toHaveProperty("servername", "pin.invalid");
  });

  it("and refuses a certificate for another name", async () => {
    expect(await get("https://other.invalid/")).toEqual(failure("unreachable"));
    expect(requests).toHaveLength(0);
  });
});

describe("size", () => {
  const MB = 1024 * 1024;

  /** Sends and never finishes, so only the reader can end it. */
  function endless(body: Buffer, headers: Record<string, string> = {}) {
    let closed!: Promise<unknown>;
    handle = (_req, res) => {
      closed = once(res, "close");
      res.writeHead(200, { ...HTML, ...headers });
      res.write(body);
    };
    return () => closed;
  }

  it.each([
    ["gzip", gzipSync],
    ["br", brotliCompressSync],
  ])("stops a %s bomb and closes the socket", async (encoding, compress) => {
    const bomb = compress(Buffer.alloc(32 * MB));
    const closed = endless(bomb, { "content-encoding": encoding });

    expect(await get()).toEqual(failure("too-big"));
    await closed();
  });

  it("stops more than 2 MB on the wire", async () => {
    const closed = endless(gzipSync(randomBytes(3 * MB)), {
      "content-encoding": "gzip",
    });

    expect(await get()).toEqual(failure("too-big"));
    await closed();
  });

  it("refuses a declared length over 2 MB without waiting", async () => {
    const closed = endless(Buffer.from("<p>"), {
      "content-length": String(2 * MB + 1),
    });

    expect(await get()).toEqual(failure("too-big"));
    await closed();
  });

  it.each([
    ["on the wire", Buffer.alloc(2 * MB + 1, "a"), {}],
    [
      "unpacked",
      gzipSync(Buffer.alloc(3 * MB + 1, "a")),
      { "content-encoding": "gzip" },
    ],
  ])("refuses one byte over the limit %s", async (_where, body, headers) => {
    endless(body, headers);

    expect(await get()).toEqual(failure("too-big"));
  });

  it("takes a page just inside both limits", async () => {
    handle = page(Buffer.alloc(2 * MB, "a"));
    expect((await get()).ok).toBe(true);

    handle = page(gzipSync(Buffer.alloc(3 * MB, "a")), {
      "content-encoding": "gzip",
    });
    expect((await get()).ok).toBe(true);
  });
});

describe("time", () => {
  it("ends a drip at the deadline", async () => {
    handle = (_req, res) => {
      res.writeHead(200, HTML);
      const drip = setInterval(() => res.write("."), 20);
      res.on("close", () => clearInterval(drip));
    };
    const started = Date.now();

    expect(await get(undefined, { timeoutMs: 300 })).toEqual(
      failure("timeout"),
    );
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("ends a server that never answers", async () => {
    handle = () => {};

    expect(await get(undefined, { timeoutMs: 100 })).toEqual(
      failure("timeout"),
    );
  });

  it("covers every hop together", async () => {
    handle = (req, res) => {
      setTimeout(() => page("", { location: "/again" }, 302)(req, res), 80);
    };

    expect(await get(undefined, { timeoutMs: 200 })).toEqual(
      failure("timeout"),
    );
  });
});

describe("load", () => {
  it("refuses a third fetch at once", async () => {
    const waiting: ServerResponse[] = [];
    handle = (_req, res) => waiting.push(res);

    const two = [get(), get()];
    expect(await get()).toEqual(failure("busy"));

    await vi.waitFor(() => expect(waiting).toHaveLength(2));
    for (const res of waiting) page()(res.req, res);
    expect((await Promise.all(two)).map((got) => got.ok)).toEqual([true, true]);
  });

  it("keeps a timed-out lookup's place until the lookup ends", async () => {
    const lookups: ((answers: LookupAddress[]) => void)[] = [];
    const resolve = () =>
      new Promise<LookupAddress[]>((answer) => lookups.push(answer));
    const stuck = () => get(undefined, { resolve, timeoutMs: 50 });

    expect(await Promise.all([stuck(), stuck()])).toEqual([
      failure("timeout"),
      failure("timeout"),
    ]);
    expect(await get()).toEqual(failure("busy"));

    for (const answer of lookups) answer([PUBLIC]);
    await vi.waitFor(async () => expect((await get()).ok).toBe(true));
  });
});
