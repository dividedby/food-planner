// Which addresses a pasted link may reach: public web servers, and nothing on
// this machine or its network.

import { BlockList, isIP } from "node:net";

function blockList(subnets: string[]) {
  const list = new BlockList();
  for (const subnet of subnets) {
    const [address, prefix] = subnet.split("/");
    list.addSubnet(
      address,
      Number(prefix),
      isIP(address) === 4 ? "ipv4" : "ipv6",
    );
  }
  return list;
}

const RESERVED_V4 = blockList([
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/4",
  "240.0.0.0/4",
]);

// IPv6 is allow first: only global unicast, less the special ranges inside it.
const GLOBAL_V6 = blockList(["2000::/3"]);
const RESERVED_V6 = blockList([
  "2001::/23",
  "2001:db8::/32",
  "2002::/16",
  "3fff::/20",
]);

/**
 * IMPORT_BLOCKED_ADDRESSES: this server's own public addresses. Null when it
 * can't be read, so that a typo blocks everything instead of nothing.
 */
function blockedHere(): BlockList | null {
  const list = new BlockList();
  const setting = process.env.IMPORT_BLOCKED_ADDRESSES ?? "";
  for (const entry of setting.split(",")) {
    if (!entry.trim()) continue;
    const [address, prefix, ...rest] = entry.trim().split("/");
    const family = isIP(address);
    const bits = family === 4 ? 32 : 128;
    const digits = prefix === undefined || /^\d{1,3}$/.test(prefix);
    const length = prefix === undefined ? bits : Number(prefix);
    if (!family || rest.length || !digits || length > bits) {
      console.error("import: bad IMPORT_BLOCKED_ADDRESSES");
      return null;
    }
    list.addSubnet(address, length, family === 4 ? "ipv4" : "ipv6");
  }
  return list;
}

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (!family || ip.includes("%")) return false;
  const type = family === 4 ? "ipv4" : "ipv6";
  const open =
    family === 4
      ? !RESERVED_V4.check(ip, type)
      : GLOBAL_V6.check(ip, type) && !RESERVED_V6.check(ip, type);
  const blocked = blockedHere();
  return open && blocked !== null && !blocked.check(ip, type);
}

const LOCAL_ENDINGS = ["localhost", "local", "internal"];

/** A full public name: no single labels, no local endings, no empty labels. */
function isPublicName(host: string) {
  const labels = host.split(".");
  return (
    labels.length > 1 &&
    labels.every(Boolean) &&
    !LOCAL_ENDINGS.includes(labels[labels.length - 1])
  );
}

export type CheckedUrl =
  { ok: true; url: URL } | { ok: false; reason: "not-a-link" | "not-allowed" };

/**
 * Checks what can be told from the address alone. A name that passes still has
 * to have every address it resolves to checked.
 */
export function checkUrl(address: string): CheckedUrl {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { ok: false, reason: "not-a-link" };
  }
  const refused = { ok: false, reason: "not-allowed" } as const;
  if (url.protocol !== "http:" && url.protocol !== "https:") return refused;
  if (url.port || url.username || url.password) return refused;
  if (url.hostname.endsWith(".")) url.hostname = url.hostname.slice(0, -1);

  // The parsed name, never the typed one: "127.1" is 127.0.0.1 by now. IPv6
  // comes in brackets, which isIP doesn't take.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const allowed = isIP(host) ? isPublicAddress(host) : isPublicName(host);
  return allowed ? { ok: true, url } : refused;
}
