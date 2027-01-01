// A night's buttons as a form posts them, on a temporary database.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { planDinner } from "@/app/plan/actions";
import { getNight, planNight, planWas, setLocked } from "@/lib/db/nights";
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
