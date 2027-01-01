import { afterEach, describe, expect, it, vi } from "vitest";
import { checkUrl, isPublicAddress } from "@/lib/import/address";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const reason = (address: string) => {
  const checked = checkUrl(address);
  return checked.ok ? "ok" : checked.reason;
};

describe("isPublicAddress", () => {
  it.each([
    "1.1.1.1",
    "8.8.8.8",
    "100.63.255.255",
    "100.128.0.0",
    "172.15.255.255",
    "172.32.0.0",
    "192.0.1.1",
    "198.20.0.0",
    "223.255.255.255",
    "2606:4700::1",
    "2001:200::1",
    "2a00:1450::5",
  ])("allows %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(true);
  });

  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "100.64.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.0.0.1",
    "192.0.2.1",
    "192.88.99.1",
    "192.168.1.1",
    "198.18.0.1",
    "198.19.255.255",
    "198.51.100.1",
    "203.0.113.1",
    "224.0.0.1",
    "240.0.0.1",
    "255.255.255.255",
    "::",
    "::1",
    "::ffff:1.1.1.1",
    "::ffff:7f00:1",
    "::127.0.0.1",
    "64:ff9b::7f00:1",
    "fd00:ec2::254",
    "fe80::1",
    "fe80::1%eth0",
    "2606:4700::1%eth0",
    "ff02::1",
    "2002::",
    "2001::1",
    "2001:db8::1",
    "3fff::1",
    "4000::1",
    "not an address",
    "",
  ])("refuses %s", (ip) => {
    expect(isPublicAddress(ip)).toBe(false);
  });
});

describe("IMPORT_BLOCKED_ADDRESSES", () => {
  it("refuses the listed addresses and ranges, and no others", () => {
    vi.stubEnv("IMPORT_BLOCKED_ADDRESSES", " 1.1.1.1, 2606:4700:1::/64 ,");

    expect(isPublicAddress("1.1.1.1")).toBe(false);
    expect(isPublicAddress("2606:4700:1::99")).toBe(false);
    expect(isPublicAddress("1.1.1.2")).toBe(true);
    expect(isPublicAddress("2606:4700:2::1")).toBe(true);
    expect(reason("https://1.1.1.1/")).toBe("not-allowed");
  });

  it.each([
    "soup",
    "1.1.1.1/",
    "1.1.1.1/33",
    "1.1.1.1/a",
    "1.1.1.1/8/8",
    "1.1.1.1/-1",
    "1.1.1.1/1.5",
    "2606:4700::/129",
  ])("refuses everything when it holds %s", (entry) => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("IMPORT_BLOCKED_ADDRESSES", entry);

    expect(isPublicAddress("8.8.8.8")).toBe(false);
  });
});

describe("checkUrl", () => {
  it.each([
    "https://moonkitchen.example/soup?page=2",
    "http://moonkitchen.example:80/",
    "https://moonkitchen.example:443/",
    "https://[2606:4700::1]/",
  ])("allows %s", (address) => {
    expect(reason(address)).toBe("ok");
  });

  it("drops one trailing dot from the name", () => {
    const checked = checkUrl("https://moonkitchen.example./soup");

    expect(checked.ok && checked.url.href).toBe(
      "https://moonkitchen.example/soup",
    );
  });

  it.each([
    "ftp://moonkitchen.example/",
    "file:///etc/hosts",
    "javascript:alert(1)",
    "https://moonkitchen.example:8443/",
    "http://moonkitchen.example:443/",
    "https://cook@moonkitchen.example/",
    "https://cook:secret@moonkitchen.example/",
    "http://localhost/",
    "http://LOCALHOST./",
    "http://ⓛocalhost/",
    "http://pantry/",
    "http://pantry./",
    "http://soup.localhost/",
    "http://nas.local/",
    "http://db.internal./",
    "http://pantry../",
    "http://2130706433/",
    "http://0x7f.1/",
    "http://0177.0.0.1/",
    "http://127.1/",
    "http://127。0。0。1/",
    "http://[::1]/",
    "http://[::ffff:7f00:1]/",
    "http://[::127.0.0.1]/",
    "http://[64:ff9b::7f00:1]/",
    "http://[fd00:ec2::254]/",
    "http://[2002::]/",
    "http://[2001::1]/",
    "http://[3fff::1]/",
  ])("refuses %s", (address) => {
    expect(reason(address)).toBe("not-allowed");
  });

  it.each(["soup", "", "http://", "http://[fe80::1%25eth0]/"])(
    "doesn't take %j as a link",
    (address) => {
      expect(reason(address)).toBe("not-a-link");
    },
  );
});
