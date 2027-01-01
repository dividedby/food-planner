// The Month and the Plan tabs as they're sent, on a temporary database.

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Night from "@/app/plan/[date]/page";
import Month from "@/app/plan/month/page";
import Week from "@/app/plan/page";
import tileStyles from "@/components/DayTile.module.css";
import { CHOICES } from "@/lib/allergy/choices";
import { addFoodRule, setHousehold } from "@/lib/db/household";
import {
  cookedIt,
  planNight,
  rateNight,
  recordActual,
  setBadge,
  setLocked,
} from "@/lib/db/nights";
import { deleteRecipe, listRecipes, saveRecipe } from "@/lib/db/recipes";
import { RATINGS, type Rating } from "@/lib/rating";
import type { StickerId } from "@/lib/stickers";
import { NOW, testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
  // A Wednesday.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2027-01-06T18:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

const PAST = "2027-01-05";
const TODAY = "2027-01-06";
const LATER = "2027-01-07";

type Query = Record<string, string>;
const props = (query: Query) => ({
  params: Promise.resolve({}),
  searchParams: Promise.resolve(query),
});
const month = async (query: Query = {}) =>
  renderToStaticMarkup(await Month(props(query)));
const week = async (query: Query = {}) =>
  renderToStaticMarkup(await Week(props(query)));

const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const attribute = (html: string, name: string) =>
  html.match(new RegExp(` ${name}="([^"]*)"`))?.[1];

/** What's in each place in the grid, empty for a gap. */
const cells = (html: string) =>
  [...html.matchAll(/<td>(.*?)<\/td>/g)].map(([, inside]) => inside);
/** The tile for a day of the month shown. */
const tile = (html: string, date: string) =>
  cells(html).filter(Boolean)[Number(date.slice(8)) - 1];
const label = (html: string, date: string) =>
  attribute(tile(html, date), "aria-label");
const href = (html: string, date: string) =>
  attribute(tile(html, date), "href");
/** What's under the grid. */
const below = (html: string) => html.match(/<\/table>(.*?)<\/main>/)![1];

/** Where each tab leads, and which one is current. */
function tabs(html: string) {
  const nav = html.match(/<nav[^>]*aria-label="Plan views">(.*?)<\/nav>/)![1];
  const links = [...nav.matchAll(/<a([^>]*)>([^<]*)<\/a>/g)];
  return {
    ...Object.fromEntries(
      links.map(([, attributes, name]) => [
        name,
        attribute(attributes, "href"),
      ]),
    ),
    current: links.find(([link]) => link.includes('aria-current="page"'))?.[2],
  };
}

function save(
  title: string,
  {
    ingredients = ["2 slices bread"],
    sticker = "bread" as StickerId,
    totalMinutes = 0,
  } = {},
) {
  return saveRecipe(
    db(),
    {
      title,
      sticker,
      original: {
        ...(totalMinutes && { totalMinutes }),
        ingredients: ingredients.map((line) => ({ text: line })),
        steps: [],
      },
    },
    NOW,
  );
}
const plan = (date: string, recipeId: number) =>
  planNight(db(), date, { kind: "dinner", recipeId });

/** A recipe the allergy check warns about, and the warning's words. */
function saveWarned() {
  for (const food of CHOICES.allergy) addFoodRule(db(), "allergy", food, NOW);
  const id = save("Moon Toast");
  const warning = listRecipes(db()).find((row) => row.id === id)!.warning!;
  return { id, warning: warning.text };
}

describe("the Month", () => {
  it("is this month's tiles in order, Monday first", async () => {
    const html = await month();
    const grid = cells(html);

    // January 2027 starts on a Friday and ends on a Sunday.
    expect(grid).toHaveLength(35);
    expect(grid.slice(0, 4)).toEqual(["", "", "", ""]);
    expect(
      grid
        .slice(4)
        .map((cell) => attribute(cell, "aria-label")!.split(", ")[1]),
    ).toEqual(Array.from({ length: 31 }, (_, n) => `January ${n + 1}`));
    expect(text(html.match(/<thead>.*<\/thead>/)![0])).toBe(
      "Mon Monday Tue Tuesday Wed Wednesday Thu Thursday Fri Friday Sat Saturday Sun Sunday",
    );
  });

  it("names the month, with the ones beside it", async () => {
    const html = await month();

    expect(html).toMatch(/<h1[^>]*>January<\/h1>/);
    expect(text(html)).toContain("Month before January 2027 Month after");
    expect(html).toContain('href="/plan/month?month=2026-12"');
    expect(html).toContain('href="/plan/month?month=2027-02"');
    expect(html).not.toContain("Back to this month");
  });

  it("shows another month, with a way back and nothing of tonight", async () => {
    const html = await month({ month: "2028-02" });

    expect(html).toMatch(/<h1[^>]*>February<\/h1>/);
    expect(text(html)).toContain("February 2028");
    expect(html).toContain('href="/plan/month"');
    expect(cells(html).filter(Boolean)).toHaveLength(29);
    expect(label(html, "2028-02-01")).toBe("Tuesday, February 1, 2028, open");
    expect(below(html)).toBe("");
  });

  it("links no month past 2000 or 2100", async () => {
    const first = await month({ month: "2000-01" });
    const last = await month({ month: "2100-12" });

    expect(first).not.toContain("Month before");
    expect(last).not.toContain("Month after");
  });

  it.each(["soon", "1999-12", "2101-01"])(
    "shows this month for ?month=%s",
    async (value) => {
      expect(text(await month({ month: value }))).toContain("January 2027");
    },
  );

  it("tells past, today and open apart", async () => {
    const html = await month();

    expect(label(html, PAST)).toBe("Tuesday, January 5, nothing planned");
    expect(href(html, PAST)).toBeUndefined();
    expect(tile(html, PAST)).not.toContain("<svg");
    expect(label(html, TODAY)).toBe("Wednesday, January 6, open");
    expect(tile(html, TODAY)).toContain('aria-current="date"');
    expect(href(html, TODAY)).toBe(`/plan/${TODAY}`);
    expect(label(html, LATER)).toBe("Thursday, January 7, open");
    expect(href(html, LATER)).toBe(`/plan/${LATER}`);
    expect(tile(html, LATER)).not.toContain("aria-current");
    expect(tile(html, LATER)).not.toContain("<svg");
  });

  it("shows what's planned, past nights with no rating color", async () => {
    plan(PAST, save("Moon Toast"));
    planNight(db(), LATER, { kind: "leftovers" });
    planNight(db(), "2027-01-08", { kind: "eating-out" });

    const html = await month();

    expect(label(html, PAST)).toBe("Tuesday, January 5, Moon Toast");
    expect(tile(html, PAST)).toContain("#bread");
    expect(href(html, PAST)).toBe(`/plan/${PAST}`);
    for (const rating of Object.keys(RATINGS) as Rating[]) {
      expect(tile(html, PAST)).not.toContain(tileStyles[rating]);
    }
    expect(label(html, LATER)).toBe("Thursday, January 7, Leftovers");
    expect(tile(html, LATER)).toContain("#leftovers");
    expect(label(html, "2027-01-08")).toBe("Friday, January 8, Eating out");
    expect(tile(html, "2027-01-08")).toContain("#ate-out");
  });

  it.each([
    [
      "made it",
      () => cookedIt(db(), PAST, save("Comet Stew", { sticker: "soup" })),
      "Comet Stew",
      "#soup",
    ],
    [
      "something else",
      () =>
        recordActual(db(), PAST, {
          kind: "something-else",
          title: "Sun Salad",
        }),
      "Sun Salad",
      "#something-else",
    ],
    [
      "something with no name",
      () => recordActual(db(), PAST, { kind: "something-else" }),
      "Something else",
      "#something-else",
    ],
    [
      "ate out",
      () => recordActual(db(), PAST, { kind: "ate-out" }),
      "Ate out",
      "#ate-out",
    ],
    [
      "leftovers",
      () => recordActual(db(), PAST, { kind: "leftovers" }),
      "Leftovers",
      "#leftovers",
    ],
  ])("shows a recorded night: %s", async (_, record, name, sticker) => {
    record();

    const html = await month();

    expect(label(html, PAST)).toBe(`Tuesday, January 5, ${name}`);
    expect(tile(html, PAST)).toContain(sticker);
    expect(href(html, PAST)).toBe(`/plan/${PAST}`);
  });

  it("shows what was cooked instead of the plan, without its warning", async () => {
    const { id, warning } = saveWarned();
    plan(PAST, id);
    expect(label(await month(), PAST)).toContain(warning);

    cookedIt(db(), PAST, save("Comet Stew", { ingredients: ["1 moon pear"] }));
    const html = await month();

    expect(label(html, PAST)).toBe("Tuesday, January 5, Comet Stew");
  });

  it.each(Object.keys(RATINGS) as Rating[])(
    "colors and names a night rated %s",
    async (rating) => {
      cookedIt(db(), PAST, save("Moon Toast"));
      rateNight(db(), PAST, { rating });

      const html = await month();

      expect(label(html, PAST)).toBe(
        `Tuesday, January 5, Moon Toast, ${RATINGS[rating].word}`,
      );
      expect(tile(html, PAST)).toContain(tileStyles[rating]);
      // A heart for loved and a cross for not again, beside the sticker.
      expect(tile(html, PAST).match(/<svg/g)).toHaveLength(
        rating === "loved" || rating === "not-again" ? 2 : 1,
      );
    },
  );

  it("keeps a badge, and links a past night for it alone", async () => {
    setBadge(db(), PAST, "date-night");
    plan(LATER, save("Moon Toast"));
    setBadge(db(), LATER, "birthday");

    const html = await month();

    expect(label(html, PAST)).toBe(
      "Tuesday, January 5, nothing planned, Date night",
    );
    expect(href(html, PAST)).toBe(`/plan/${PAST}`);
    expect(tile(html, PAST)).toContain("#date-night");
    expect(label(html, LATER)).toBe(
      "Thursday, January 7, Moon Toast, Birthday",
    );
  });

  it("says a night is locked, in the Week's words when open", async () => {
    setLocked(db(), LATER, true);
    planNight(db(), "2027-01-08", { kind: "leftovers" });
    setLocked(db(), "2027-01-08", true);

    const html = await month();

    expect(label(html, LATER)).toBe(
      "Thursday, January 7, nothing planned, locked",
    );
    expect(label(html, "2027-01-08")).toBe(
      "Friday, January 8, Leftovers, locked",
    );
  });

  it("warns in the words of the Recipes list", async () => {
    const { id, warning } = saveWarned();
    plan(LATER, id);

    expect(label(await month(), LATER)).toBe(
      `Thursday, January 7, Moon Toast, ${warning}`,
    );
  });

  it("keeps the title of a deleted recipe, planned or cooked", async () => {
    const id = save("Moon Toast");
    plan(PAST, id);
    cookedIt(db(), "2027-01-04", id);
    deleteRecipe(db(), id, TODAY);

    const html = await month();

    expect(label(html, PAST)).toBe("Tuesday, January 5, Moon Toast");
    expect(tile(html, PAST)).toContain("#something-else");
    expect(label(html, "2027-01-04")).toBe("Monday, January 4, Moon Toast");
    expect(tile(html, "2027-01-04")).toContain("#bread");
  });
});

describe("tonight, under the grid", () => {
  it("asks for a dinner when open", async () => {
    const tonight = below(await month());

    expect(text(tonight)).toBe("Wed 6 Tonight Pick a dinner");
    expect(tonight).toContain(`href="/plan/${TODAY}"`);
  });

  it("shows the dinner, its warning and when to start", async () => {
    const { warning } = saveWarned();
    plan(TODAY, save("Comet Stew", { totalMinutes: 210, sticker: "soup" }));
    setHousehold(db(), { dinnerTime: "18:30" });

    let tonight = below(await month());

    expect(text(tonight)).toContain("Tonight Comet Stew");
    expect(text(tonight)).toContain(warning);
    expect(text(tonight)).toContain("Start by 3:00");
    expect(tonight).toContain("#soup");

    setHousehold(db(), { dinnerTime: null });
    tonight = below(await month());
    expect(text(tonight)).not.toContain("Start by");
  });

  it("says nothing is planned on a locked open night", async () => {
    setLocked(db(), TODAY, true);

    expect(text(below(await month()))).toBe("Wed 6 Tonight Nothing planned");
  });

  it("shows what happened once recorded", async () => {
    const { id } = saveWarned();
    plan(TODAY, id);
    setHousehold(db(), { dinnerTime: "18:30" });
    recordActual(db(), TODAY, { kind: "ate-out" });

    const tonight = below(await month());

    expect(text(tonight)).toBe("Wed 6 Tonight Ate out");
  });
});

describe("late in the evening, US Central", () => {
  it("is still the 31st, and January", async () => {
    // Already February in UTC.
    vi.setSystemTime(new Date("2027-02-01T02:00:00Z"));

    const html = await month();

    expect(text(html)).toContain("January 2027");
    expect(tile(html, "2027-01-31")).toContain('aria-current="date"');
    expect(text(below(html))).toContain("Sun 31 Tonight");
  });
});

describe("the tabs", () => {
  it.each([
    ["this week", "2027-01-06", {}, "/plan", "2027-01"],
    [
      "another week",
      "2027-01-06",
      { week: "2027-03-17" },
      "/plan?week=2027-03-15",
      "2027-03",
    ],
    [
      "a week over two months, by its Thursday",
      "2027-01-06",
      { week: "2027-03-29" },
      "/plan?week=2027-03-29",
      "2027-04",
    ],
    ["this week over two months", "2027-03-31", {}, "/plan", "2027-03"],
    [
      "the first week",
      "2027-01-06",
      { week: "2000-01-01" },
      "/plan?week=2000-01-01",
      "2000-01",
    ],
  ])("on %s", async (_, date, query: Query, here, shown) => {
    vi.setSystemTime(new Date(`${date}T18:00:00Z`));

    expect(tabs(await week(query))).toEqual({
      Week: here,
      Month: `/plan/month?month=${shown}`,
      current: "Week",
    });
  });

  it.each([
    ["this month", {}, "/plan", "2027-01"],
    ["another month", { month: "2027-03" }, "/plan?week=2027-03-01", "2027-03"],
  ])("on %s", async (_, query: Query, weekTab, shown) => {
    expect(tabs(await month(query))).toEqual({
      Week: weekTab,
      Month: `/plan/month?month=${shown}`,
      current: "Month",
    });
  });

  it("aren't on a night's page, which links to its month", async () => {
    const html = renderToStaticMarkup(
      await Night({
        params: Promise.resolve({ date: "2027-03-10" }),
        searchParams: Promise.resolve({}),
      }),
    );

    expect(html).not.toContain("Plan views");
    expect(html).toContain('href="/plan/month?month=2027-03"');
    expect(text(html)).toContain("See the month");
  });
});
