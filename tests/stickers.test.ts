import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { STICKERS } from "@/lib/stickers";

const publicDir = new URL("../public/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, publicDir), "utf8");

const stickerFiles = readdirSync(new URL("stickers/", publicDir))
  .filter((name) => name.endsWith(".svg"))
  .map((name) => `stickers/${name}`);

const unsafe = {
  script: /<(?:[\w-]+:)?script\b/i,
  "event handler": /\son[a-z]+\s*=/i,
  "href outside the file": /\bhref\s*=\s*(?!["']#)/i,
  "url() outside the file": /url\((?!\s*["']?#)/i,
  "CSS import": /@import/i,
  "DTD or entity": /<!(?:DOCTYPE|ENTITY)/i,
  "stylesheet instruction": /<\?xml-stylesheet/i,
};

describe("sticker artwork", () => {
  it("uses each id once across all sticker files", () => {
    const ids = stickerFiles.flatMap((file) =>
      Array.from(
        read(file).matchAll(/\sid\s*=\s*(["'])(.*?)\1/g),
        (match) => match[2],
      ),
    );
    const repeated = ids.filter((id, index) => ids.indexOf(id) !== index);

    expect(ids).not.toHaveLength(0);
    expect(repeated).toEqual([]);
  });

  it("is listed in lib/stickers, id for id and file for file", () => {
    const drawn = stickerFiles.flatMap((file) =>
      Array.from(
        read(file).matchAll(/<symbol\b[^>]*?\sid="([^"]+)"/g),
        (match) => [match[1], file.slice("stickers/".length, -".svg".length)],
      ),
    );

    expect(STICKERS).toEqual(Object.fromEntries(drawn));
  });

  it.each(stickerFiles)("gives every symbol in %s a viewBox", (file) => {
    const symbols = read(file).match(/<symbol\b[^>]*>/g) ?? [];

    expect(symbols).not.toHaveLength(0);
    expect(symbols.filter((tag) => !/\sviewBox\s*=/.test(tag))).toEqual([]);
  });

  it.each([...stickerFiles, "icon.svg"])(
    "has no scripts or external references in %s",
    (file) => {
      const svg = read(file);
      const found = Object.entries(unsafe)
        .filter(([, pattern]) => pattern.test(svg))
        .map(([label]) => label);

      expect(found).toEqual([]);
    },
  );
});
