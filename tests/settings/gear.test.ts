// The kitchen gear form as the page sends it and a browser posts it back, on a
// temporary database.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveGear } from "@/app/settings/gear/actions";
import Page from "@/app/settings/gear/page";
import { getGear, setGear } from "@/lib/db/household";
import { GEAR_KEYS } from "@/lib/gear";
import { testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
// Only works inside a request.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});

type Query = Record<string, string | string[]>;
type Fields = Record<string, string>;

const render = async (query: Query = {}) =>
  renderToStaticMarkup(
    await Page({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );

const plain = (value: string) =>
  value.replace(/&quot;/g, '"').replace(/&#x27;/g, "'");

/** What the form posts as it stands: its hidden field and the checked radios. */
async function open() {
  const fields: Fields = {};
  for (const [tag] of (await render()).matchAll(/<input[^>]*>/g)) {
    const attribute = (name: string) =>
      new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
    if (attribute("type") === "radio" && attribute("checked") === undefined) {
      continue;
    }
    fields[attribute("name")!] = plain(attribute("value")!);
  }
  return fields;
}

function form(fields: Fields) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

/** Saves, which redirects back to the page, and returns that address's query. */
async function save(fields: Fields) {
  const digest = await saveGear(form(fields)).then(
    () => undefined,
    (error: { digest?: string }) => error.digest,
  );
  const [, , url] = digest!.split(";");
  const to = new URL(url, "http://x");
  expect(to.pathname).toBe("/settings/gear");
  return Object.fromEntries(to.searchParams);
}

/** What the page says at that address. */
async function said(query: Query) {
  const html = await render(query);
  return plain(/<p[^>]*role="status"[^>]*>(.*?)<\/p>/.exec(html)![1]);
}

describe("the form", () => {
  it("shows every piece, each with one of four answers picked", async () => {
    const html = await render();

    expect(html.match(/<fieldset/g)).toHaveLength(GEAR_KEYS.length);
    expect(html.match(/type="radio"/g)).toHaveLength(GEAR_KEYS.length * 4);
    expect(html.match(/checked=""/g)).toHaveLength(GEAR_KEYS.length);
  });

  it("starts on the defaults, or what's stored", async () => {
    setGear(db(), "wok", "a-lot");
    setGear(db(), "oven", "dont-have");

    const fields = await open();

    expect(fields).toMatchObject({
      oven: "dont-have",
      stovetop: "a-lot",
      "sheet-pan": "a-lot",
      microwave: "ask-first",
      wok: "a-lot",
    });
  });
});

describe("saving", () => {
  it("writes nothing when nothing was changed, and says so", async () => {
    const to = await save(await open());

    expect(getGear(db())).toEqual({});
    expect(await said(to)).toBe("Nothing changed, so nothing was saved.");
  });

  it("writes only the piece that was changed", async () => {
    const to = await save({ ...(await open()), wok: "sometimes" });

    expect(getGear(db())).toEqual({ wok: "sometimes" });
    expect(await said(to)).toBe("Saved. Sometimes: Wok.");
  });

  it("writes every piece when all are changed, and names them", async () => {
    const all = Object.fromEntries(GEAR_KEYS.map((key) => [key, "dont-have"]));

    const to = await save({ ...(await open()), ...all });

    expect(getGear(db())).toEqual(all);
    // The answer once, however many pieces took it.
    const words = await said(to);
    expect(words).toMatch(/^Saved\. Don’t have: Oven, Stovetop, /);
    expect(words.match(/Don’t have/g)).toHaveLength(1);
    expect(words.split(", ")).toHaveLength(GEAR_KEYS.length);
  });

  it("can put a piece back to its default", async () => {
    setGear(db(), "oven", "dont-have");

    await save({ ...(await open()), oven: "a-lot" });

    expect(getGear(db())).toEqual({ oven: "a-lot" });
  });

  it("keeps what two people changed on different pieces", async () => {
    const first = await open();
    const second = await open();

    await save({ ...first, wok: "a-lot" });
    await save({ ...second, grill: "dont-have" });

    expect(getGear(db())).toEqual({ wok: "a-lot", grill: "dont-have" });
  });

  it("doesn't undo a change with an untouched answer", async () => {
    setGear(db(), "wok", "sometimes");
    const old = await open();
    setGear(db(), "wok", "dont-have");

    await save({ ...old, grill: "a-lot" });

    expect(getGear(db())).toEqual({ wok: "dont-have", grill: "a-lot" });
  });

  it("ignores unknown pieces and answers", async () => {
    const fields = await open();
    const was = { ...JSON.parse(fields.was), "moon-oven": "ask-first" };

    const to = await save({
      ...fields,
      was: JSON.stringify(was),
      "moon-oven": "a-lot",
      wok: "every day",
      grill: "",
      smoker: "sometimes",
    });

    expect(getGear(db())).toEqual({ smoker: "sometimes" });
    expect(await said(to)).toBe("Saved. Sometimes: Smoker.");
  });

  it("leaves a piece alone when its answer isn't sent", async () => {
    const { was } = await open();

    await save({ was });

    expect(getGear(db())).toEqual({});
  });

  it.each([
    undefined,
    "",
    "not json",
    "null",
    "7",
    '"wok"',
    "[]",
    "{}",
    '{"wok":"often"}',
    '{"wok":null}',
  ])("writes nothing when what the form showed is %j", async (was) => {
    await save({ wok: "a-lot", ...(was === undefined ? {} : { was }) });

    expect(getGear(db())).toEqual({});
  });
});

describe("what's said", () => {
  it("is nothing before a save", async () => {
    expect(await said({})).toBe("");
  });

  it("changes address with every save, so it's heard again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const first = await save(await open());
    vi.advanceTimersByTime(1);
    const second = await save(await open());
    vi.useRealTimers();

    expect(second).not.toEqual(first);
  });

  it.each<Query>([
    { saved: "wok" },
    { saved: "moon-oven" },
    { saved: "<b>Moonroot</b>" },
    { saved: ["wok", "grill"] },
  ])("is nothing for %j, which was never saved", async (query) => {
    expect(await said(query)).toBe("");
  });

  it("is what's stored now", async () => {
    setGear(db(), "wok", "dont-have");

    expect(await said({ saved: "wok,moonroot" })).toBe(
      "Saved. Don’t have: Wok.",
    );
  });

  it("puts the pieces under their answers", async () => {
    const to = await save({
      ...(await open()),
      oven: "sometimes",
      grill: "dont-have",
      wok: "sometimes",
      blender: "a-lot",
    });

    expect(await said(to)).toBe(
      "Saved. A lot: Blender. Sometimes: Oven, Wok. Don’t have: Grill.",
    );
  });
});
