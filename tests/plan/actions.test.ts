// A night's buttons as a form posts them, on a temporary database.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  answerDinner,
  lockNight,
  markNight,
  movePlan,
  planDinner,
  recordMeal,
  undoNight,
} from "@/app/plan/actions";
import {
  getNight,
  planNight,
  planWas,
  recordActual,
  setBadge,
  setLocked,
  undoWas,
} from "@/lib/db/nights";
import { deleteRecipe, getRecipe } from "@/lib/db/recipes";
import { today } from "@/lib/today";
import { saveToast, testDb } from "../db/helpers";

// Only works inside a request.
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const db = testDb();
beforeEach(() => {
  Object.assign(globalThis, { picnicDb: db() });
});
afterEach(() => {
  vi.useRealTimers();
});

const NIGHT = "2100-03-04";

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}

/** Where an action sends the browser, and how. */
async function sentTo(action: Promise<unknown>) {
  const digest = await action.then(
    () => "",
    (error: { digest?: string }) => error.digest ?? "",
  );
  const [, how, path] = digest.split(";");
  expect(how).toBe("replace");
  return path;
}

const tap = (
  fields: Record<string, string>,
  date = NIGHT,
  was = planWas(db(), date),
) => sentTo(planDinner(date, form({ was, ...fields })));

const button = (id: number) =>
  `${id} ${getRecipe(db(), id)!.createdAt.getTime()}`;
const saved = (date = NIGHT) => `/plan?week=${date}&saved=${date}`;

describe("a night's buttons", () => {
  it("plans a recipe, leftovers and eating out, then clears", async () => {
    const id = saveToast(db());

    expect(await tap({ recipe: button(id) })).toBe(saved());
    expect(getNight(db(), NIGHT)).toMatchObject({ plannedRecipeId: id });

    for (const kind of ["leftovers", "eating-out"]) {
      expect(await tap({ kind })).toBe(saved());
      expect(getNight(db(), NIGHT)!.plannedKind).toBe(kind);
    }

    expect(await tap({ kind: "clear" })).toBe(saved());
    expect(getNight(db(), NIGHT)!.plannedKind).toBeNull();
  });

  it("still plans tonight late in the evening, US Central", async () => {
    // Still the 6th at home, and already the 7th in UTC.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-07T02:00:00Z"));

    expect(await tap({ kind: "leftovers" }, "2027-01-06")).toBe(
      saved("2027-01-06"),
    );
    expect(getNight(db(), "2027-01-06")!.plannedKind).toBe("leftovers");
  });

  it("goes back to the night when it changed or the recipe went", async () => {
    const id = saveToast(db());
    const was = planWas(db(), NIGHT);
    planNight(db(), NIGHT, { kind: "leftovers" });

    expect(await tap({ kind: "eating-out" }, NIGHT, was)).toBe(
      `/plan/${NIGHT}?did=stale`,
    );

    const old = button(id);
    deleteRecipe(db(), id, today());
    expect(await tap({ recipe: old })).toBe(`/plan/${NIGHT}?did=gone`);
    expect(getNight(db(), NIGHT)!.plannedKind).toBe("leftovers");
  });

  it("goes back to a night that can't be changed, which says why", async () => {
    setLocked(db(), NIGHT, true);

    expect(await tap({ kind: "leftovers" })).toBe(`/plan/${NIGHT}`);
    expect(await tap({ kind: "leftovers" }, "2000-01-03")).toBe(
      "/plan/2000-01-03",
    );
    expect(getNight(db(), "2000-01-03")).toBeUndefined();
  });

  it.each([
    ["no choice", NIGHT, {}],
    ["an unknown kind", NIGHT, { kind: "dinner" }],
    ["a recipe with no createdAt", NIGHT, { recipe: "1" }],
    ["a recipe that isn't numbers", NIGHT, { recipe: "one two" }],
    ["a nonsense was", NIGHT, { kind: "leftovers", was: "{}" }],
    ["no was", NIGHT, { kind: "leftovers", was: "" }],
    ["a day that isn't", "2100-02-30", { kind: "leftovers" }],
    ["a day past 2100", "2101-01-01", { kind: "leftovers" }],
    ["a path for a day", "../kitchen", { kind: "leftovers" }],
  ])("writes nothing for %s", async (_, date, fields) => {
    saveToast(db());

    const sent = planDinner(date, form({ was: "open", ...fields }));

    expect(await sentTo(sent)).toBe("/plan");
    expect(db().$client.prepare("SELECT * FROM nights").all()).toEqual([]);
  });
});

const NEXT = "2100-03-05";
const rows = () => db().$client.prepare("SELECT * FROM nights").all();
// The time that makes each address a new one.
const withoutAt = async (sent: Promise<string>) =>
  (await sent).replace(/&at=\d+$/, "");

describe("moving a night", () => {
  /** What "Move to" posts, and a drop adds `via` to. */
  const fields = (to = NEXT) => ({
    was: planWas(db(), NIGHT),
    to: `${to} ${planWas(db(), to)}`,
  });
  const move = (data: Record<string, string>, from = NIGHT) =>
    withoutAt(sentTo(movePlan(from, form(data))));

  it.each<[string, Record<string, string>]>([
    ["the night", {}],
    ["the Week", { via: "week" }],
  ])("from %s goes to the target's week", async (_, via) => {
    planNight(db(), NIGHT, { kind: "leftovers" });

    expect(await move({ ...fields(), ...via })).toBe(
      `/plan?week=${NEXT}&saved=${NEXT}&from=${NIGHT}`,
    );
    expect(getNight(db(), NEXT)!.plannedKind).toBe("leftovers");
    expect(getNight(db(), NIGHT)!.plannedKind).toBeNull();
  });

  it.each<[string, Record<string, string>, string]>([
    ["the night", {}, `/plan/${NIGHT}?`],
    ["the Week", { via: "week" }, `/plan?week=${NIGHT}&`],
  ])("goes back to %s when it can't", async (_, via, back) => {
    planNight(db(), NIGHT, { kind: "leftovers" });
    const old = { ...fields(), ...via };
    planNight(db(), NEXT, { kind: "eating-out" });

    expect(await move(old)).toBe(`${back}did=move-stale`);

    setLocked(db(), NEXT, true);
    expect(await move({ ...fields(), ...via })).toBe(`${back}did=move-fixed`);
    expect(getNight(db(), NIGHT)!.plannedKind).toBe("leftovers");
  });

  it.each<[string, string, Record<string, string>]>([
    ["no target", NIGHT, { was: "open" }],
    ["a target with no was", NIGHT, { was: "open", to: NEXT }],
    ["a target that isn't a day", NIGHT, { was: "open", to: "soon open" }],
    ["a day that isn't", NIGHT, { was: "open", to: "2100-02-30 open" }],
    ["a nonsense was", NIGHT, { was: "{}", to: `${NEXT} open` }],
    ["a nonsense target was", NIGHT, { was: "open", to: `${NEXT} {}` }],
    ["a path to move from", "../kitchen", { was: "open", to: `${NEXT} open` }],
  ])("writes nothing for %s", async (_, from, data) => {
    expect(await sentTo(movePlan(from, form(data)))).toBe("/plan");
    expect(rows()).toEqual([]);
  });
});

describe("locks and badges", () => {
  const lock = (locked: string, date = NIGHT) =>
    withoutAt(sentTo(lockNight(date, form({ locked }))));
  const mark = (badge: string, date = NIGHT) =>
    withoutAt(sentTo(markNight(date, form({ badge }))));

  it("locks and unlocks, and a double tap changes nothing", async () => {
    for (const [wanted, locked] of [
      ["yes", true],
      ["yes", true],
      ["no", false],
    ] as const) {
      expect(await lock(wanted)).toBe(`/plan/${NIGHT}?did=lock`);
      expect(getNight(db(), NIGHT)!.locked).toBe(locked);
    }
  });

  it("marks a night, locked or not, and takes the badge off", async () => {
    setLocked(db(), NIGHT, true);

    expect(await mark("date-night")).toBe(`/plan/${NIGHT}?did=special`);
    expect(getNight(db(), NIGHT)!.badge).toBe("date-night");

    await mark("");
    expect(getNight(db(), NIGHT)!.badge).toBeNull();
  });

  it.each([
    ["past", "2000-01-03", () => {}],
    ["recorded", NIGHT, () => recordActual(db(), NIGHT, { kind: "ate-out" })],
  ])("leaves a %s night alone", async (_, date, fix) => {
    fix();
    const before = rows();

    expect(await lock("yes", date)).toBe(`/plan/${date}`);
    expect(await mark("birthday", date)).toBe(`/plan/${date}`);
    expect(rows()).toEqual(before);
  });

  it("writes nothing for nonsense", async () => {
    setBadge(db(), NIGHT, "away");
    const before = rows();

    for (const sent of [
      lockNight(NIGHT, form({ locked: "maybe" })),
      lockNight(NIGHT, form({})),
      lockNight("2101-01-01", form({ locked: "yes" })),
      markNight(NIGHT, form({ badge: "busy-night" })),
      markNight(NIGHT, form({ badge: "constructor" })),
      markNight(NIGHT, form({})),
      markNight("soon", form({ badge: "away" })),
    ]) {
      expect(await sentTo(sent)).toBe("/plan");
    }
    expect(rows()).toEqual(before);
  });
});

const DONE = "2000-01-03";

describe("how a night went", () => {
  const send = (fields: Record<string, string>, date = DONE) =>
    withoutAt(
      sentTo(recordMeal(date, form({ was: planWas(db(), date), ...fields }))),
    );
  const planToast = () => {
    const id = saveToast(db());
    planNight(db(), DONE, { kind: "dinner", recipeId: id });
    return id;
  };

  it("goes on to Rate a meal after Made it", async () => {
    const id = planToast();
    const was = planWas(db(), DONE);
    const tapped = { made: button(id), was };

    expect(await send(tapped)).toBe(`/plan/${DONE}/rate`);
    expect(await send(tapped)).toBe(`/plan/${DONE}/rate`);
    expect(getNight(db(), DONE)!.actualKind).toBe("made-it");
  });

  it.each<[string, Record<string, string>, string, string | null]>([
    ["ate out", { kind: "ate-out" }, "ate-out", null],
    ["leftovers", { kind: "leftovers" }, "leftovers", null],
    [
      "a name",
      { kind: "something-else", title: "  Moon   pie " },
      "something-else",
      "Moon pie",
    ],
    [
      "no name",
      { kind: "something-else", title: " \u200b " },
      "something-else",
      null,
    ],
  ])("goes back to the night after %s", async (_, fields, kind, title) => {
    expect(await send(fields)).toBe(`/plan/${DONE}?did=recorded`);
    expect(getNight(db(), DONE)).toMatchObject({
      actualKind: kind,
      actualTitle: title,
    });
  });

  it("goes back to the night after a recipe from the list", async () => {
    const id = planToast();

    expect(await send({ recipe: button(id) })).toBe(
      `/plan/${DONE}?did=recorded`,
    );
    expect(getNight(db(), DONE)!.actualKind).toBe("made-it");
  });

  it("goes back to the night when nothing was recorded", async () => {
    const id = saveToast(db());
    const was = planWas(db(), DONE);
    planNight(db(), DONE, { kind: "leftovers" });

    expect(await send({ kind: "ate-out", was })).toBe(
      `/plan/${DONE}?did=stale`,
    );

    const old = button(id);
    deleteRecipe(db(), id, today());
    expect(await send({ recipe: old })).toBe(`/plan/${DONE}?did=gone`);
    expect(await send({ kind: "ate-out" }, NIGHT)).toBe(`/plan/${NIGHT}`);
    expect(getNight(db(), DONE)!.actualKind).toBeNull();
    expect(getNight(db(), NIGHT)).toBeUndefined();
  });

  it.each<[string, string, Record<string, string>]>([
    ["no choice", DONE, {}],
    ["an unknown kind", DONE, { kind: "made-it" }],
    ["a recipe that isn't numbers", DONE, { made: "one two" }],
    [
      "a name too long",
      DONE,
      { kind: "something-else", title: "a".repeat(201) },
    ],
    ["a nonsense was", DONE, { kind: "ate-out", was: "{}" }],
    ["a path for a day", "../kitchen", { kind: "ate-out" }],
  ])("writes nothing for %s", async (_, date, fields) => {
    const sent = recordMeal(date, form({ was: "open", ...fields }));

    expect(await sentTo(sent)).toBe("/plan");
    expect(rows()).toEqual([]);
  });

  it("undoes what the page showed, and says when it changed", async () => {
    await send({ kind: "ate-out" });
    const was = undoWas(getNight(db(), DONE));
    const undo = (shown = was) =>
      withoutAt(sentTo(undoNight(DONE, form({ was: shown }))));

    expect(await undo("[]")).toBe(`/plan/${DONE}?did=stale`);
    expect(await undo()).toBe(`/plan/${DONE}?did=undone`);
    expect(await undo()).toBe(`/plan/${DONE}?did=undone`);
    expect(getNight(db(), DONE)!.actualKind).toBeNull();

    for (const sent of [
      undoNight("soon", form({ was })),
      undoNight(DONE, form({})),
    ]) {
      expect(await sentTo(sent)).toBe("/plan");
    }
  });

  it("moves or drops the dinner we didn't make", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2027-01-06T18:00:00Z"));
    const answer = (date: string, fields: Record<string, string>) =>
      withoutAt(
        sentTo(
          answerDinner(date, form({ was: planWas(db(), date), ...fields })),
        ),
      );
    const id = saveToast(db());
    for (const date of ["2027-01-04", "2027-01-05"]) {
      planNight(db(), date, { kind: "dinner", recipeId: id });
      recordActual(db(), date, { kind: "ate-out" });
    }

    expect(await answer("2027-01-04", { to: "2027-01-08" })).toBe(
      "/plan/2027-01-04?did=moved&to=2027-01-08",
    );
    expect(await answer("2027-01-05", { to: "2027-01-08" })).toBe(
      "/plan/2027-01-05?did=taken",
    );
    expect(await answer("2027-01-05", { drop: "yes" })).toBe(
      "/plan/2027-01-05?did=dropped",
    );
    expect(getNight(db(), "2027-01-05")!.displaced).toBe("dropped");
  });

  it.each<[string, Record<string, string>]>([
    ["no answer", {}],
    ["both answers", { to: NIGHT, drop: "yes" }],
    ["a night that isn't", { to: "soon" }],
    ["a nonsense was", { drop: "yes", was: "{}" }],
  ])("changes nothing for %s", async (_, fields) => {
    const sent = answerDinner(DONE, form({ was: "open", ...fields }));

    expect(await sentTo(sent)).toBe("/plan");
    expect(rows()).toEqual([]);
  });
});

it("sends the same thing done again to a new address, so it's said again", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  planNight(db(), NIGHT, { kind: "leftovers" });
  const was = planWas(db(), NIGHT);
  const to = "2100-03-05";
  const again = async (act: () => Promise<unknown>) => {
    const first = await sentTo(act());
    vi.advanceTimersByTime(1000);
    expect(await sentTo(act())).not.toBe(first);
  };

  await again(() => movePlan(NIGHT, form({ was, to: `${to} open` })));
  await again(() => lockNight(to, form({ locked: "yes" })));
  await again(() => markNight(to, form({ badge: "birthday" })));
});
