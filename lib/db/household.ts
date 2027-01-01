import { and, eq } from "drizzle-orm";
import type { Db } from "./client";
import { foodRules, gear, household } from "./schema";

type FoodRuleKind = (typeof foodRules.$inferSelect)["kind"];
type GearUse = (typeof gear.$inferSelect)["use"];

export function getHousehold(db: Db) {
  const row = db.select().from(household).get();
  return {
    servings: row?.servings ?? null,
    dinnerTime: row?.dinnerTime ?? null,
  };
}

export function setHousehold(
  db: Db,
  values: { servings?: number | null; dinnerTime?: string | null },
) {
  db.insert(household)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: household.id, set: { id: 1, ...values } })
    .run();
}

export function markAllergiesAnswered(db: Db, now: Date) {
  db.insert(household)
    .values({ id: 1, allergiesAnsweredAt: now })
    .onConflictDoUpdate({
      target: household.id,
      set: { allergiesAnsweredAt: now },
    })
    .run();
}

function foods(db: Db, kind: FoodRuleKind) {
  return db
    .select()
    .from(foodRules)
    .where(eq(foodRules.kind, kind))
    .orderBy(foodRules.food)
    .all()
    .map((rule) => rule.food);
}

/** Null is "not set"; an empty list is "none". */
export function getAllergies(db: Db): string[] | null {
  const row = db.select().from(household).get();
  return row?.allergiesAnsweredAt ? foods(db, "allergy") : null;
}

export function getFoodsToAvoid(db: Db) {
  return foods(db, "avoid");
}

/** One rule per food. An allergy replaces "avoid", never the other way. */
export function addFoodRule(
  db: Db,
  kind: FoodRuleKind,
  food: string,
  now: Date,
) {
  // One spelling per food, so capitals, spaces, invisible characters or the way
  // an accent is encoded can't make a second rule.
  const name = food
    .replace(/\p{Cf}/gu, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase()
    .normalize("NFC");
  if (!name) throw new Error("A food can't be blank");
  db.transaction((tx) => {
    const existing = tx
      .select()
      .from(foodRules)
      .where(eq(foodRules.food, name))
      .get();
    if (existing?.kind === kind || existing?.kind === "allergy") return;

    tx.insert(foodRules)
      .values({ kind, food: name })
      .onConflictDoUpdate({ target: foodRules.food, set: { kind } })
      .run();
    if (kind === "allergy") markAllergiesAnswered(tx, now);
  });
}

/**
 * Removes a rule of this kind only, so an old "food to avoid" page can't take
 * the allergy it became. Removing the last allergy leaves allergies "not set":
 * taking one off doesn't say there are none.
 */
export function removeFoodRule(db: Db, kind: FoodRuleKind, food: string) {
  db.transaction((tx) => {
    const { changes } = tx
      .delete(foodRules)
      .where(and(eq(foodRules.kind, kind), eq(foodRules.food, food)))
      .run();
    if (kind === "allergy" && changes && !foods(tx, "allergy").length) {
      tx.update(household).set({ allergiesAnsweredAt: null }).run();
    }
  });
}

export function setGear(db: Db, key: string, use: GearUse) {
  db.insert(gear)
    .values({ key, use })
    .onConflictDoUpdate({ target: gear.key, set: { use } })
    .run();
}

export function getGear(db: Db): Record<string, GearUse> {
  return Object.fromEntries(
    db
      .select()
      .from(gear)
      .all()
      .map((row) => [row.key, row.use]),
  );
}
