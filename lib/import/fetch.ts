// Fetches the one page a person pasted. The address is theirs, so every hop is
// checked, the connection is pinned to the checked addresses, and time and size
// are capped. Logs carry the hostname and a reason, nothing else.

import type { LookupAddress } from "node:dns";
import { lookup } from "node:dns/promises";
import {
  request as httpRequest,
  type ClientRequest,
  type IncomingMessage,
} from "node:http";
import { request as httpsRequest, type RequestOptions } from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { finished, type Readable } from "node:stream";
import { createBrotliDecompress, createGunzip } from "node:zlib";
import { checkUrl, isPublicAddress } from "./address";

export type FetchFailure =
  | "not-a-link"
  | "not-allowed"
  | "refused"
  | "paid"
  | "gone"
  | "timeout"
  | "unreachable"
  | "busy"
  | "redirects"
  | "too-big"
  | "not-a-page"
  | "skipped";

export type Page =
  | { ok: true; html: string; finalUrl: string }
  | { ok: false; reason: FetchFailure };

export type FetchDeps = {
  resolve: (hostname: string) => Promise<LookupAddress[]>;
  request: (url: URL, options: RequestOptions) => ClientRequest;
  timeoutMs: number;
  /** Hosts never to ask, on any hop */
  skip: (hostname: string) => boolean;
};

const DEFAULTS: FetchDeps = {
  resolve: (hostname) => lookup(hostname, { all: true }),
  request: (url, options) =>
    (url.protocol === "https:" ? httpsRequest : httpRequest)(url, options),
  timeoutMs: 10_000,
  skip: () => false,
};

const MAX_REDIRECTS = 5;
const MAX_WIRE_BYTES = 2 * 1024 * 1024;
const MAX_PAGE_BYTES = 3 * 1024 * 1024;
const MAX_FETCHES = 2;

const HEADERS = {
  "User-Agent": "Picnic/0.1 (household recipe app)",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Encoding": "gzip, br",
  "Accept-Language": "en-US,en;q=0.9",
};

const STATUSES: Record<number, FetchFailure> = {
  401: "refused",
  402: "paid",
  403: "refused",
  404: "gone",
  410: "gone",
  429: "refused",
  451: "refused",
};
const REDIRECTS = [301, 302, 303, 307, 308];

class Stop extends Error {
  constructor(readonly reason: FetchFailure) {
    super(reason);
  }
}

let active = 0;

export async function fetchPage(
  address: string,
  deps: Partial<FetchDeps> = {},
): Promise<Page> {
  const { resolve, request, timeoutMs, skip } = { ...DEFAULTS, ...deps };
  let host = hostOf(address);
  const fail = (reason: FetchFailure): Page => {
    console.warn("import:", reason, host);
    return { ok: false, reason };
  };
  if (active >= MAX_FETCHES) return fail("busy");
  active++;

  const signal = AbortSignal.timeout(timeoutMs);
  // A DNS lookup can't be cancelled and holds one of libuv's few threads, so
  // this fetch keeps its place until the lookup is over, even past the deadline.
  let resolving: Promise<unknown> | undefined;
  const release = () => {
    active--;
  };

  try {
    let next = address;
    for (let redirects = 0; ; redirects++) {
      const checked = checkUrl(next);
      if (!checked.ok) throw new Stop(checked.reason);
      const { url } = checked;
      host = url.hostname;
      if (skip(host)) throw new Stop("skipped");

      let answers: LookupAddress[] = [];
      // Node connects to an IP literal without a lookup; checkUrl has vetted it.
      if (!isIP(host.replace(/^\[|\]$/g, ""))) {
        const pending = Promise.resolve(host).then(resolve);
        resolving = pending;
        const done = () => {
          resolving = undefined;
        };
        pending.then(done, done);
        answers = await beforeDeadline(pending, signal);
        if (!answers.length) throw new Stop("unreachable");
        if (!answers.every((answer) => isPublicAddress(answer.address))) {
          throw new Stop("not-allowed");
        }
      }

      const req = request(url, {
        agent: false,
        headers: HEADERS,
        lookup: pinned(answers),
        signal,
      });
      try {
        const res = await respond(req);
        const status = res.statusCode ?? 0;
        const location = res.headers.location;
        if (REDIRECTS.includes(status) && location) {
          if (redirects === MAX_REDIRECTS) throw new Stop("redirects");
          if (!URL.canParse(location, url)) throw new Stop("not-a-page");
          const target = new URL(location, url);
          if (url.protocol === "https:" && target.protocol === "http:") {
            throw new Stop("not-allowed");
          }
          next = target.href;
          continue;
        }
        if (status !== 200) {
          throw new Stop(
            STATUSES[status] ?? (status >= 500 ? "unreachable" : "not-a-page"),
          );
        }
        return { ok: true, html: await readPage(res), finalUrl: url.href };
      } finally {
        req.destroy();
      }
    }
  } catch (error) {
    // After the deadline, a destroyed socket reports a reset, not a timeout.
    if (error instanceof Stop) return fail(error.reason);
    return fail(signal.aborted ? "timeout" : "unreachable");
  } finally {
    if (resolving) resolving.then(release, release);
    else release();
  }
}

function hostOf(address: string) {
  return URL.canParse(address) ? new URL(address).hostname : "";
}

/** Hands the socket only the addresses already checked, in either shape. */
function pinned(answers: LookupAddress[]): LookupFunction {
  return (_hostname, options, callback) => {
    process.nextTick(() => {
      if (options.all) callback(null, answers);
      else callback(null, answers[0].address, answers[0].family);
    });
  };
}

function beforeDeadline<T>(promise: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    signal.addEventListener("abort", abort, { once: true });
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

function respond(req: ClientRequest) {
  return new Promise<IncomingMessage>((resolve, reject) => {
    req.on("response", resolve);
    req.on("error", reject);
    // Some replies, such as an unasked-for upgrade, close without an error.
    req.on("close", () => reject(new Error("closed")));
    req.end();
  });
}

function decompressor(encoding: string) {
  switch (encoding.trim().toLowerCase()) {
    case "":
    case "identity":
      return null;
    case "gzip":
    case "x-gzip":
      return createGunzip();
    case "br":
      return createBrotliDecompress();
    default:
      // Including two layers: Node joins repeated headers with a comma.
      throw new Stop("not-a-page");
  }
}

async function readPage(res: IncomingMessage) {
  const contentType = res.headers["content-type"] ?? "";
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (type !== "text/html" && type !== "application/xhtml+xml") {
    throw new Stop("not-a-page");
  }
  if (Number(res.headers["content-length"]) > MAX_WIRE_BYTES) {
    throw new Stop("too-big");
  }
  const decoder = decompressor(res.headers["content-encoding"] ?? "");
  return decodeText(await readBody(res, decoder), contentType);
}

/** The whole body, counted as it arrives and as it comes out. */
function readBody(
  res: IncomingMessage,
  decoder: ReturnType<typeof decompressor>,
) {
  return new Promise<Buffer>((resolve, reject) => {
    const body: Readable = decoder ?? res;
    const chunks: Buffer[] = [];
    let wire = 0;
    let size = 0;
    const fail = (error: Error) => {
      res.destroy();
      decoder?.destroy();
      reject(error);
    };

    res.on("data", (chunk: Buffer) => {
      wire += chunk.length;
      if (wire > MAX_WIRE_BYTES) fail(new Stop("too-big"));
    });
    finished(res, (error) => {
      if (error) fail(error);
    });
    body.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_PAGE_BYTES) fail(new Stop("too-big"));
      else chunks.push(chunk);
    });
    body.on("end", () => resolve(Buffer.concat(chunks)));
    if (decoder) {
      decoder.on("error", () => fail(new Stop("not-a-page")));
      res.pipe(decoder);
    }
  });
}

const HEADER_CHARSET = /charset\s*=[\s"']*([\w.:+-]+)/i;
const META_CHARSET = /<meta\s[^<>]*?charset\s*=[\s"']*([\w.:+-]+)/i;

function decodeText(body: Buffer, contentType: string) {
  const charset =
    HEADER_CHARSET.exec(contentType)?.[1] ??
    META_CHARSET.exec(body.toString("latin1", 0, 4096))?.[1];
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(charset ?? "utf-8");
  } catch {
    decoder = new TextDecoder();
  }
  return decoder.decode(body);
}
