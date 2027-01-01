import { describe, expect, it } from "vitest";
import { addressKey } from "@/lib/recipes/url";

const SAVED = "https://moonkitchen.example/toast?page=2";

describe("addressKey", () => {
  it.each([
    "http://moonkitchen.example/toast?page=2",
    "https://www.MoonKitchen.example/toast?page=2",
    "https://moonkitchen.example/toast/?page=2#method",
    "https://moonkitchen.example/toast?utm_source=x&page=2&fbclid=a&gclid=b",
  ])("is the same recipe for %s", (address) => {
    expect(addressKey(address)).toBe(addressKey(SAVED));
  });

  it.each([
    "https://moonkitchen.example/toast",
    "https://moonkitchen.example/toast?page=3",
    "https://moonkitchen.example/Toast?page=2",
    "https://blog.moonkitchen.example/toast?page=2",
  ])("is a different recipe for %s", (address) => {
    expect(addressKey(address)).not.toBe(addressKey(SAVED));
  });
});
