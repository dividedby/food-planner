// Taking check-offs back in any order, with Drops, moves and changes by hand in
// between, over short random sequences. Seeded, so a failure comes back.

import { describe, expect, it } from "vitest";
import {
  checkOffList,
  putBack,
  undoCheckOff,
  type Checked,
} from "@/lib/db/check-off";
import { changeItem, listItems, stockItem } from "@/lib/db/kitchen";
import { addExtra, dropFromList, undoDrop, undoStore } from "@/lib/db/list";
import { planNight, planWas, swapNights } from "@/lib/db/nights";
import { saveRecipe } from "@/lib/db/recipes";
import { kitchenItems, listLines, nights } from "@/lib/db/schema";
import { identity, LEVELS, PLACES, type Level } from "@/lib/kitchen/items";
import { lineKey } from "@/lib/kitchen/list";
import { NOW, TODAY, testDb } from "./helpers";

const db = testDb();
const NIGHTS = [TODAY, "2027-01-01", "2027-01-02"];
const FOODS = ["lime", "milk"];
// A couple of seconds here, more in CI. Raise all three to look harder.
const SEQUENCES = 100;
const STEPS = 14;
const TIMEOUT = 30_000;

/** mulberry32: a whole number below `n`. */
function seeded(seed: number) {
  return (n: number) => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) % n;
  };
}

const remembered = () => [...undoStore(db())];
const checks = () =>
  remembered().flatMap(([token, one]) =>
    one.kind === "check" ? [{ token, record: one as Checked }] : [],
  );
/** What hasn't been taken back, with the time it wrote. */
const standing = (key?: string) =>
  checks().flatMap(({ record }) =>
    record.items
      .filter((item) => !item.back && (!key || item.key === key))
      .map((item) => ({ ...item, at: record.at })),
  );

const row = (food: string) =>
  PLACES.flatMap((place) => listItems(db(), place)).find(
    (item) => identity(item.name) === food,
  );
const snapshot = (food: string) => {
  const own = row(food);
  return own
    ? `${own.place} ${own.level} ${own.useBy} ${own.useBySetByHand}`
    : "none";
};

/** Dinner lines on the List, and those a Drop still holds. */
const dinnerLines = () => [
  ...db()
    .select()
    .from(listLines)
    .all()
    .filter((line) => line.nightDate),
  ...remembered().flatMap(([, one]) =>
    one.kind === "drop" && !one.undone ? one.lines : [],
  ),
];
const extraLine = () =>
  db()
    .select()
    .from(listLines)
    .all()
    .find((line) => !line.nightDate)!;

/** `hands` are the levels set by hand while one stood, real changes only. */
type Before = Record<string, { base: string; hands: Level[]; stood: boolean }>;

/** The rule, as far as it can be seen after any step. */
function holds(before: Before, story: string) {
  for (const food of FOODS) {
    const { base, hands, stood } = before[food];
    if (standing(food).length) {
      // While one stands the food is had, unless said otherwise by hand.
      if (!hands.length) expect(row(food)?.level, story).toBe("have");
    } else if (stood && snapshot(food) !== base) {
      // All taken back: as before, or as said by hand, and said to be. After
      // a last "Have it" the row looks as a check-off left it, so what was said
      // before that can come back.
      const last = hands.at(-1);
      const said = last === "have" ? hands : [last];
      expect(said, story).toContain(row(food)?.level);
      const kept = checks().some(({ record }) =>
        record.items.some((item) => item.key === food && item.back?.kept),
      );
      expect(kept, story).toBe(true);
    }
  }
  // Nothing reads as bought unless a standing check-off bought it.
  for (const line of dinnerLines()) {
    const by = standing(lineKey(line.name)).map((item) => item.at);
    expect(by, story).toContain(line.checkedAt!.getTime());
  }
  // And what a standing one wrote still says so.
  for (const item of standing()) {
    for (const { id } of item.lines) {
      expect(
        dinnerLines().some((line) => line.id === id && line.checkedAt),
        story,
      ).toBe(true);
    }
  }
  const bought = standing().filter((item) => item.extras.length);
  expect(extraLine().checkedAt?.getTime(), story).toBe(bought[0]?.at);
}

describe("taking check-offs back", () => {
  it("ends as it began, whatever the order", { timeout: TIMEOUT }, () => {
    const recipeId = saveRecipe(
      db(),
      {
        title: "Comet Stew",
        sticker: "bread",
        original: {
          ingredients: [{ text: "2 limes" }, { text: "1 cup milk" }],
          steps: [],
        },
      },
      NOW,
    );
    for (let seed = 1; seed <= SEQUENCES; seed += 1) {
      // Each write at its own time, all on one day.
      let tick = 0;
      const later = () => new Date(NOW.getTime() + ++tick * 1000);
      const pick = seeded(seed);
      const one = <T>(all: T[]) => all[pick(all.length)] as T | undefined;
      const log: string[] = [];

      undoStore(db()).clear();
      for (const table of [listLines, nights, kitchenItems]) {
        db().delete(table).run();
      }
      for (const date of NIGHTS.slice(0, 2)) {
        planNight(db(), date, { kind: "dinner", recipeId });
      }
      stockItem(db(), { place: "fridge", name: "Milk" }, TODAY);
      changeItem(db(), row("milk")!.id, row("milk")!, { level: "low" }, TODAY);
      addExtra(db(), { name: "lime" }, NOW);

      const before = Object.fromEntries(
        FOODS.map((food) => [food, { base: "", hands: [], stood: false }]),
      ) as Before;
      const watch = () => {
        for (const food of FOODS) {
          const stood = standing(food).length > 0;
          before[food] = stood
            ? { ...before[food], stood }
            : { base: snapshot(food), hands: [], stood };
        }
      };
      const story = () => `seed ${seed}: ${log.join("; ")}`;

      const check = (keys: string[]) => {
        log.push(`check ${keys}`);
        checkOffList(db(), { keys }, later());
      };
      const checkExtra = () => {
        log.push("check Extra");
        const { id, createdAt } = extraLine();
        const extra = { id, made: createdAt.getTime() };
        checkOffList(db(), { keys: [], extra }, later());
      };
      const undo = () => {
        const token = one(
          checks()
            .filter(({ record }) => record.items.some((item) => !item.back))
            .map((check) => check.token),
        );
        if (!token) return;
        const n = checks().findIndex((check) => check.token === token);
        log.push(`undo #${n}`);
        undoCheckOff(db(), token);
      };
      const back = (food: string) => {
        log.push(`put back ${food}`);
        putBack(db(), food, later());
      };
      const drop = () => {
        const date = one(NIGHTS)!;
        const was = planWas(db(), date);
        if (!was.startsWith("dinner")) return;
        log.push(`drop ${date}`);
        dropFromList(db(), date, was, TODAY);
      };
      const undrop = () => {
        const token = one(
          remembered()
            .filter(([, one]) => one.kind === "drop" && !one.undone)
            .map(([token]) => token),
        );
        if (!token) return;
        log.push(`undo drop, ${undoDrop(db(), token, TODAY)}`);
      };
      const move = () => {
        const from = one(NIGHTS)!;
        const to = one(NIGHTS)!;
        log.push(`swap ${from} ${to}`);
        swapNights(db(), from, to);
      };
      const byHand = () => {
        const food = one(FOODS)!;
        const own = row(food);
        if (!own) return;
        const level = one(LEVELS)!;
        log.push(`${food} ${level}`);
        changeItem(db(), own.id, own, { level }, TODAY);
        if (before[food].stood && level !== own.level) {
          before[food].hands.push(level);
        }
      };
      const steps = [
        () => check([one(FOODS)!]),
        () => check(FOODS),
        checkExtra,
        undo,
        undo,
        () => back(one(FOODS)!),
        drop,
        undrop,
        move,
        byHand,
        byHand,
      ];

      for (let step = 0; step < STEPS; step += 1) {
        watch();
        const next = one(steps)!;
        next();
        for (const food of FOODS) {
          before[food].stood ||= standing(food).length > 0;
        }
        holds(before, story());
      }

      while (standing().length) {
        watch();
        if (pick(2)) undo();
        else back(one(standing())!.key);
        holds(before, story());
      }
      expect(dinnerLines(), story()).toEqual([]);
      expect(extraLine().checkedAt, story()).toBeNull();
    }
  });
});
