import { describe, expect, it } from "vitest";
import sites from "@/data/recipe-sites.json";

describe("data/recipe-sites.json", () => {
  it("names each site once, with an https address", () => {
    expect(sites.length).toBeGreaterThan(0);
    for (const site of sites) {
      expect(site.name).toBeTruthy();
      expect(new URL(site.url).protocol).toBe("https:");
    }
    expect(new Set(sites.map((site) => site.url)).size).toBe(sites.length);
  });
});
