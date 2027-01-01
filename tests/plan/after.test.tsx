// After dinner as it's sent: "How did it go?", "Made something else", a
// recorded night and Rate a meal, on a temporary database.

import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Night from "@/app/plan/[date]/page";
import Else from "@/app/plan/[date]/else/page";
import Rate from "@/app/plan/[date]/rate/page";
import { RateForm } from "@/app/plan/[date]/rate/RateForm";
import { saveRating } from "@/app/plan/actions";
import Week from "@/app/plan/page";
import { CHOICES } from "@/lib/allergy/choices";
import { notChecked } from "@/lib/allergy/words";
import { addFoodRule } from "@/lib/db/household";
import {
  answerDisplaced,
  cookedIt,
  getNight,
  planNight,
  planWas,
  rateNight,
  recordActual,
  recordedWas,
  setLocked,
  undoRecord,
  undoWas,
} from "@/lib/db/nights";
import { deleteRecipe, listRecipes, saveRecipe } from "@/lib/db/recipes";
import { foodRules } from "@/lib/db/schema";
import { NOW, testDb } from "../db/helpers";

vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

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
const props = (date: string, query: Query = {}) => ({
  params: Promise.resolve({ date }),
  searchParams: Promise.resolve(query),
});
const night = async (date: string, query: Query = {}) =>
  renderToStaticMarkup(await Night(props(date, query)));
const week = async (query: Query = {}) =>
  renderToStaticMarkup(
    await Week({
      params: Promise.resolve({}),
      searchParams: Promise.resolve(query),
    }),
  );
const other = async (date: string, query: Query = {}) =>
  renderToStaticMarkup(await Else(props(date, query)));
const rate = async (date: string) =>
  renderToStaticMarkup(await Rate(props(date)));

const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
/** The words on each tile that says how a night went, none for no question. */
function tiles(html: string) {
  const asked = /<section[^>]*><h2[^>]*>How did.*?<\/section>/.exec(html);
  if (!asked) return [];
  return [...asked[0].matchAll(/<(button|a) [^>]*>(.*?)<\/\1>/g)].map(
    ([, , inside]) => text(inside),
  );
}
/** The inputs of one name, each with its value and whether it's checked. */
const inputs = (html: string, name: string) =>
  [...html.matchAll(/<input[^>]*>/g)]
    .map(([input]) => input)
    .filter((input) => input.includes(`name="${name}"`));
const values = (html: string, name: string) =>
  inputs(html, name).map((input) => /value="([^"]*)"/.exec(input)?.[1]);
const checked = (html: string, name: string) =>
  values(html, name).filter((_, n) =>
    inputs(html, name)[n].includes("checked"),
  );

/** What each button of one name sends. */
const sends = (html: string, name: string) =>
  [...html.matchAll(/<button[^>]*>/g)]
    .map(([button]) => button)
    .filter((button) => button.includes(`name="${name}"`))
    .map((button) => /value="([^"]*)"/.exec(button)?.[1]);

/** The key of Rate a meal's form, wherever it is on the page. */
function findKey(node: ReactNode): string | null | undefined {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode }>(child)) continue;
    if (child.type === RateForm) return child.key;
    const found = findKey(child.props.children);
    if (found !== undefined) return found;
  }
}

const ALL = ["Made it", "Made something else", "Ate out", "Had leftovers"];
const NOT_COOKED = ALL.slice(1);

function save(
  title: string,
  { ingredients = ["2 slices bread"], totalMinutes = 0 } = {},
) {
  return saveRecipe(
    db(),
    {
      title,
      sticker: "bread",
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
const ateOut = (date = PAST) => recordActual(db(), date, { kind: "ate-out" });

const redirected = (path: string) => ({
  digest: `NEXT_REDIRECT;replace;${path};307;`,
});

describe("How did it go?", () => {
  it.each([
    ["tonight", TODAY, "How did tonight go?"],
    ["a past night", PAST, "How did Tuesday go?"],
  ])("is asked of %s", async (_, date, heading) => {
    const id = save("Moon Toast");
    plan(date, id);

    const html = await night(date);

    expect(text(html)).toContain(heading);
    expect(tiles(html)).toEqual(ALL);
    expect(sends(html, "made")).toEqual([`${id} ${NOW.getTime()}`]);
    expect(html).toContain(`href="/plan/${date}/else"`);
    expect(html).not.toContain("This night has passed.");
  });

  it.each([
    ["nothing planned", () => {}],
    ["leftovers", () => planNight(db(), TODAY, { kind: "leftovers" })],
    ["eating out", () => planNight(db(), TODAY, { kind: "eating-out" })],
    [
      "a recipe since deleted",
      () => {
        const id = save("Moon Toast");
        plan(PAST, id);
        deleteRecipe(db(), id, TODAY);
      },
      PAST,
    ],
  ])("has no Made it with %s", async (_, fill, date = TODAY) => {
    fill();

    expect(tiles(await night(date))).toEqual(NOT_COOKED);
  });

  it("is asked of a locked night, which still says it's locked", async () => {
    setLocked(db(), TODAY, true);

    const html = await night(TODAY);

    expect(tiles(html)).toEqual(NOT_COOKED);
    expect(text(html)).toContain("This night is locked.");
  });

  it("is never asked of a day to come, or a recorded night", async () => {
    ateOut(TODAY);

    expect(tiles(await night(LATER))).toEqual([]);
    expect(tiles(await night(TODAY))).toEqual([]);
    expect(tiles(await week())).toEqual([]);
  });

  it("is on the Week that holds today, about tonight", async () => {
    plan(TODAY, save("Moon Toast"));

    const html = await week();

    expect(text(html)).toContain("How did tonight go?");
    expect(tiles(html)).toEqual(ALL);
    expect(tiles(await week({ week: "2027-01-14" }))).toEqual([]);
    expect(tiles(await week({ week: "2026-12-28" }))).toEqual([]);
  });

  it("is a section named by its question", async () => {
    const html = await night(TODAY);

    const [, id] = /<h2 id="([^"]+)">How did tonight go\?/.exec(html)!;
    expect(html).toContain(`aria-labelledby="${id}"><h2`);
  });

  it("is still about the 6th late in the evening, US Central", async () => {
    vi.setSystemTime(new Date("2027-01-07T02:00:00Z"));

    expect(text(await night(TODAY))).toContain("How did tonight go?");
    expect(tiles(await night(LATER))).toEqual([]);
    expect(text(await week())).toContain("How did tonight go?");
  });
});

describe("Made something else", () => {
  it("offers the saved recipes with their warnings, and a name", async () => {
    for (const food of CHOICES.allergy) addFoodRule(db(), "allergy", food, NOW);
    db().insert(foodRules).values({ kind: "avoid", food: "moonroot" }).run();
    const id = save("Moon Toast");
    save("Comet Stew", { ingredients: ["1 moon pear"] });
    const warning = listRecipes(db()).find((row) => row.id === id)!.warning!;

    const html = await other(PAST);

    expect(text(html)).toContain("What did you make?");
    expect(text(html)).toContain(warning.text);
    expect(text(html)).toContain(notChecked("moonroot"));
    expect(sends(html, "recipe")).toContain(`${id} ${NOW.getTime()}`);
    expect(text(html)).toContain("Something not saved here");
    expect(inputs(html, "title")[0]).toContain('maxLength="200"');
    expect(inputs(html, "title")[0]).not.toContain("required");
    expect(html).toContain(`href="/plan/${PAST}"`);
  });

  it("searches by title", async () => {
    save("Moon Toast");
    save("Comet Stew");

    const html = await other(TODAY, { q: "toast" });

    expect(text(html)).toContain("Moon Toast");
    expect(text(html)).not.toContain("Comet Stew");
    expect(html).toContain(`href="/plan/${TODAY}/else"`);
  });

  it.each([
    ["a day to come", LATER, () => {}],
    ["a recorded night", PAST, () => ateOut()],
  ])("goes to the night for %s", async (_, date, fix) => {
    fix();

    await expect(other(date)).rejects.toMatchObject(
      redirected(`/plan/${date}`),
    );
  });
});

describe("a recorded night", () => {
  it("shows what happened instead of the plan, without warnings", async () => {
    for (const food of CHOICES.allergy) addFoodRule(db(), "allergy", food, NOW);
    const toast = save("Moon Toast");
    plan(TODAY, toast);
    const stew = save("Comet Stew", { ingredients: ["1 moon pear"] });
    cookedIt(db(), TODAY, stew);
    const warning = listRecipes(db()).find((row) => row.id === toast)!.warning!;

    const html = await night(TODAY);
    const onWeek = await week();

    expect(text(html)).toContain("Comet Stew Planned: Moon Toast");
    expect(html).toContain(`href="/recipes/${stew}"`);
    expect(html).not.toContain(`href="/recipes/${toast}"`);
    expect(text(onWeek)).toContain("Comet Stew");
    expect(text(onWeek)).not.toContain("Moon Toast");
    for (const page of [html, onWeek]) {
      expect(text(page)).not.toContain(warning.text);
    }
    expect(html).not.toContain("Lock this night");
    expect(text(html)).not.toContain("already recorded");
  });

  it("says nothing of the plan when it was made", async () => {
    const id = save("Moon Toast");
    plan(PAST, id);
    cookedIt(db(), PAST, id);

    const html = await night(PAST);

    expect(text(html)).not.toContain("Planned:");
    expect(text(html)).not.toContain("You didn’t get to");
  });

  it("keeps a deleted recipe's meal, with no link or offer", async () => {
    const id = save("Moon Toast");
    plan(PAST, id);
    ateOut();
    deleteRecipe(db(), id, TODAY);

    const html = await night(PAST);

    expect(text(html)).toContain("Ate out Planned: Moon Toast");
    expect(html).not.toContain(`href="/recipes/${id}"`);
    expect(text(html)).not.toContain("You didn’t get to");
  });

  it("offers Rate it, then shows the answers", async () => {
    ateOut();

    const before = await night(PAST);

    expect(before).toContain(`href="/plan/${PAST}/rate"`);
    expect(text(before)).toContain("Rate it");

    rateNight(db(), PAST, {
      rating: "good",
      ease: "harder",
      tookMinutes: 50,
      notes: "Bring a jumper.",
    });
    const after = text(await night(PAST));

    expect(after).toContain("Good");
    expect(after).toContain("Harder than it said");
    expect(after).toContain("Took us 50 min");
    expect(after).toContain("Bring a jumper.");
    expect(after).toContain("Change the rating");
    expect(after).toContain("our answers about it go too.");
  });

  it.each([
    ["recorded", "Tuesday: Ate out."],
    ["rated", "Saved."],
  ])("says what was done: %s", async (did, words) => {
    ateOut();

    expect(text(await night(PAST, { did }))).toContain(words);
  });

  it("says a night was undone only once it is", async () => {
    expect(text(await night(PAST, { did: "undone" }))).toContain("Undone.");
    ateOut();
    expect(text(await night(PAST, { did: "undone" }))).not.toContain("Undone.");
  });

  it.each([
    ["tonight", TODAY, true],
    ["a past night", PAST, false],
  ])(
    "says before an undo whether %s will be left open",
    async (_, date, opened) => {
      const id = save("Moon Toast");
      plan(date, id);
      ateOut(date);
      const words =
        "Its planned recipe was deleted, so the night will be open.";
      expect(text(await night(date))).not.toContain(words);

      deleteRecipe(db(), id, TODAY);

      expect(text(await night(date)).includes(words)).toBe(opened);
    },
  );

  it("offers undo in a closed box", async () => {
    ateOut();

    const html = await night(PAST);

    expect(html).toMatch(
      /<details[^>]*><summary[^>]*>That’s not what happened/,
    );
    expect(html).not.toContain("<details open");
    expect(text(html)).toContain("Undo it");
    expect(text(html)).not.toContain("go too");
  });
});

describe("the dinner we didn't get to", () => {
  const setUp = (date = PAST) => {
    plan(date, save("Moon Toast"));
    ateOut(date);
  };
  const buttons = (html: string) =>
    [...html.matchAll(/<button[^>]*name="(to|drop)"[^>]*>(.*?)<\/button>/g)]
      .map(([, , inside]) => text(inside))
      .filter(Boolean);

  it("offers today for an old night, by its weekday", async () => {
    setUp();

    const html = await night(PAST);

    expect(text(html)).toContain("You didn’t get to Moon Toast.");
    expect(buttons(html)).toEqual(["Make it Wednesday", "Drop it"]);
    expect(sends(html, "to")).toEqual([TODAY]);
  });

  it("names the date past the next seven days", async () => {
    setUp();
    for (let day = 6; day <= 12; day++) {
      setLocked(db(), `2027-01-${String(day).padStart(2, "0")}`, true);
    }

    expect(buttons(await night(PAST))).toEqual([
      "Make it Wednesday, January 13",
      "Drop it",
    ]);
  });

  it("can only be dropped with no open night in reach", async () => {
    setUp();
    for (let day = 6; day <= 20; day++) {
      setLocked(db(), `2027-01-${String(day).padStart(2, "0")}`, true);
    }

    const html = await night(PAST);

    expect(buttons(html)).toEqual(["Drop it"]);
    expect(text(html)).toContain("No open night in the next two weeks.");
  });

  it.each([
    ["moved", LATER as string | null, "Moon Toast is on Thursday."],
    ["dropped", null, "Dropped Moon Toast."],
  ])("once %s, says so and offers no more", async (did, to, words) => {
    setUp();
    answerDisplaced(db(), PAST, planWas(db(), PAST), to, TODAY);

    const html = await night(PAST, { did, ...(to && { to }) });

    expect(text(html)).toContain(words);
    expect(buttons(html)).toEqual([]);
    expect(text(html)).not.toContain("You didn’t get to");
    expect(text(html).includes("stays on the night you moved it to")).toBe(
      did === "moved",
    );
  });

  it.each([
    ["taken", "That night isn’t open any more, so nothing was changed."],
    ["stale", "This night changed since this page was opened"],
  ])("says why nothing changed: %s", async (did, words) => {
    setUp();

    expect(text(await night(PAST, { did }))).toContain(words);
  });
});

describe("Rate a meal", () => {
  const cook = (totalMinutes = 0) => {
    cookedIt(db(), TODAY, save("Moon Toast", { totalMinutes }));
  };

  it("asks about a recipe we cooked", async () => {
    cook(45);

    const html = await rate(TODAY);

    expect(text(html)).toContain("Wed, Jan 6 Moon Toast");
    expect(values(html, "rating")).toEqual([
      "not-again",
      "okay",
      "good",
      "loved",
    ]);
    expect(values(html, "ease")).toEqual(["easier", "as-promised", "harder"]);
    expect(inputs(html, "tookMinutes")).toHaveLength(1);
    expect(text(html)).toContain("The recipe says 45 min.");
    expect(text(html)).toContain("Anything to remember?");
    expect(text(html)).toContain("Save to the calendar");
    expect(html).toContain(`href="/plan/${TODAY}"`);
    expect(html).not.toContain("required");
  });

  it.each([
    [
      "something not saved",
      () => recordActual(db(), TODAY, { kind: "something-else" }),
      true,
    ],
    ["ate out", () => ateOut(TODAY), false],
    [
      "leftovers",
      () => recordActual(db(), TODAY, { kind: "leftovers" }),
      false,
    ],
  ])("asks less about %s", async (_, record, took) => {
    record();

    const html = await rate(TODAY);

    expect(values(html, "rating")).toHaveLength(4);
    expect(inputs(html, "ease")).toEqual([]);
    expect(inputs(html, "tookMinutes")).toHaveLength(took ? 1 : 0);
    expect(inputs(html, "record")).toHaveLength(1);
    expect(text(html)).toContain("Anything to remember?");
  });

  it("fills in answers given, which can be taken back", async () => {
    cook();
    rateNight(db(), TODAY, {
      rating: "loved",
      ease: "easier",
      tookMinutes: 25,
      notes: "More pears.",
    });

    const html = await rate(TODAY);

    expect(checked(html, "rating")).toEqual(["loved"]);
    expect(checked(html, "ease")).toEqual(["easier"]);
    expect(values(html, "rating")).toContain("");
    expect(values(html, "ease")).toContain("");
    expect(values(html, "tookMinutes")).toEqual(["25"]);
    expect(html).toContain(">More pears.</textarea>");
  });

  // Without JavaScript a refused save's error and typed values are kept only
  // while the form keeps its key.
  it("keeps the form in place when someone else saves an answer", async () => {
    const formKey = async () => findKey(await Rate(props(TODAY)));
    cook();
    const before = await formKey();

    rateNight(db(), TODAY, { rating: "loved", notes: "Loud." });

    expect(before).toBeTruthy();
    expect(await formKey()).toBe(before);
    expect(checked(await rate(TODAY), "rating")).toEqual(["loved"]);
  });

  it("goes to the night when nothing is recorded", async () => {
    await expect(rate(TODAY)).rejects.toMatchObject(
      redirected(`/plan/${TODAY}`),
    );
  });

  /** The form as one person has it open, and their Save. */
  function open() {
    const row = getNight(db(), TODAY)!;
    const shown = {
      rating: row.rating ?? "",
      ease: row.ease ?? "",
      tookMinutes: String(row.tookMinutes ?? ""),
      notes: row.notes ?? "",
    };
    const record = recordedWas(row);
    return (typed: Partial<typeof shown>) => {
      const data = new FormData();
      data.set("record", record);
      data.set("shown", JSON.stringify(shown));
      for (const [name, value] of Object.entries({ ...shown, ...typed })) {
        // A radio group with nothing picked sends nothing.
        if (value || (name !== "rating" && name !== "ease")) {
          data.set(name, value);
        }
      }
      return saveRating(TODAY, { errors: {}, values: {} }, data);
    };
  }
  /** The address a save goes to, without the time that makes it new. */
  const sentTo = (sent: Promise<unknown>) =>
    sent.then(
      () => "",
      (error: { digest: string }) =>
        error.digest.split(";")[2].replace(/&at=\d+$/, ""),
    );
  const saved = `/plan/${TODAY}?did=rated`;

  it("keeps what each of two people answered", async () => {
    cook();
    const first = open();
    const second = open();

    expect(await sentTo(first({ rating: "loved" }))).toBe(saved);
    expect(await sentTo(second({ notes: "Loud.\r\nSticky." }))).toBe(saved);

    expect(getNight(db(), TODAY)).toMatchObject({
      rating: "loved",
      notes: "Loud.\nSticky.",
      ease: null,
      tookMinutes: null,
    });
    // Sent back as it was shown, the note's new lines aren't a change.
    const third = open();
    rateNight(db(), TODAY, { notes: "Quiet." });
    await sentTo(third({ notes: "Loud.\r\nSticky." }));
    expect(getNight(db(), TODAY)!.notes).toBe("Quiet.");
  });

  it("saves an empty form, and takes answers back", async () => {
    cook();
    expect(await sentTo(open()({}))).toBe(saved);

    await sentTo(
      open()({
        rating: "good",
        ease: "harder",
        tookMinutes: "30",
        notes: "Hot.",
      }),
    );
    expect(getNight(db(), TODAY)).toMatchObject({
      rating: "good",
      ease: "harder",
      tookMinutes: 30,
      notes: "Hot.",
    });

    // "No answer" on both groups, and both fields emptied.
    const clear = new FormData();
    clear.set("record", recordedWas(getNight(db(), TODAY)));
    clear.set(
      "shown",
      JSON.stringify({
        rating: "good",
        ease: "harder",
        tookMinutes: "30",
        notes: "Hot.",
      }),
    );
    for (const name of ["rating", "ease", "tookMinutes", "notes"]) {
      clear.set(name, "");
    }
    await sentTo(saveRating(TODAY, { errors: {}, values: {} }, clear));

    expect(getNight(db(), TODAY)).toMatchObject({
      rating: null,
      ease: null,
      tookMinutes: null,
      notes: null,
    });
  });

  it.each(["0", "10081", "soon", "2.5"])(
    "says what's wrong with %s minutes, and keeps what was typed",
    async (tookMinutes) => {
      cook();

      const state = await open()({ tookMinutes, notes: "Hot." });

      expect(state.errors).toEqual({
        tookMinutes: "Use a whole number from 1 to 10080.",
      });
      expect(state.values).toMatchObject({ tookMinutes, notes: "Hot." });
      expect(getNight(db(), TODAY)!.notes).toBeNull();
    },
  );

  it("refuses a note that's too long", async () => {
    cook();

    const state = await open()({ notes: "a".repeat(1001) });

    expect(state.errors.notes).toBe("Keep it to 1000 characters.");
  });

  it("doesn't ask of ate out what only cooking has", async () => {
    ateOut(TODAY);

    await sentTo(open()({ ease: "harder", tookMinutes: "nonsense" }));

    expect(getNight(db(), TODAY)).toMatchObject({
      ease: null,
      tookMinutes: null,
    });
  });

  it.each([
    ["undone", () => {}],
    [
      "recorded differently",
      () => recordActual(db(), TODAY, { kind: "leftovers" }),
    ],
  ])("refuses a save for a night since %s", async (_, again) => {
    ateOut(TODAY);
    const send = open();
    undoRecord(db(), TODAY, undoWas(getNight(db(), TODAY)), TODAY);
    again();

    expect(await sentTo(send({ rating: "loved" }))).toBe(
      `/plan/${TODAY}?did=stale`,
    );
    expect(getNight(db(), TODAY)?.rating ?? null).toBeNull();
  });

  it.each([
    ["an unknown rating", { rating: "superb" }],
    ["an unknown ease", { ease: "toString" }],
  ])("writes nothing for %s", async (_, typed) => {
    cook();

    expect(await sentTo(open()(typed))).toBe("/plan");
    expect(getNight(db(), TODAY)).toMatchObject({ rating: null, ease: null });
  });
});
