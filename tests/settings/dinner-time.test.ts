// The dinner time form as the page sends it and a browser posts it back, on a
// temporary database.

import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveDinnerTime } from "@/app/settings/dinner-time/actions";
import Page from "@/app/settings/dinner-time/page";
import { getHousehold, setHousehold } from "@/lib/db/household";
import { testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
// Only works inside a request.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});

type Query = Record<string, string>;

const render = async (query: Query = {}) =>
  renderToStaticMarkup(
    await Page({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );

const stored = () => getHousehold(db()).dinnerTime;

/** Saves, which redirects back to the page, and returns what's said there. */
async function save(fields: Query) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  const digest = await saveDinnerTime(data).then(
    () => undefined,
    (error: { digest?: string }) => error.digest,
  );
  const to = new URL(digest!.split(";")[2], "http://x");
  expect(to.pathname).toBe("/settings/dinner-time");
  const html = await render(Object.fromEntries(to.searchParams));
  return /<p[^>]*role="status"[^>]*>(.*?)<\/p>/.exec(html)![1];
}

describe("dinner time", () => {
  it("offers to take the time off only once there is one", async () => {
    expect(await render()).not.toContain("No set time");

    setHousehold(db(), { dinnerTime: "18:30" });
    const html = await render();

    expect(html).toContain('type="time"');
    expect(html).toContain('value="18:30"');
    expect(html).toContain("No set time");
  });

  it("saves a time, and takes it off again", async () => {
    setHousehold(db(), { servings: 2 });

    expect(await save({ time: "18:30" })).toBe("Saved. Dinner is at 6:30.");
    expect(stored()).toBe("18:30");

    expect(await save({ time: "18:30", clear: "yes" })).toContain(
      "no set dinner time",
    );
    expect(getHousehold(db())).toEqual({ servings: 2, dinnerTime: null });
  });

  it.each(["", "24:00", "18:60", "6:30", "18:30:00", "soon"])(
    "writes nothing for %j",
    async (time) => {
      setHousehold(db(), { dinnerTime: "17:00" });

      expect(await save({ time })).toContain("nothing was saved");
      expect(stored()).toBe("17:00");
    },
  );
});
