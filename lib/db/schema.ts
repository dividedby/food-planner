import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { StickerId } from "../stickers";

/** `at` is the number of servings a line's amounts were typed for */
type IngredientLine = { id: string; text: string; at?: number };
/** How many are eating a simple meal, null when skipped, and the extras ticked */
export type Picks = { eating: number | null; extras: string[] };
/** A night's picks, and the meal they were made for by id and createdAt */
export type NightPicks = Picks & { recipe: number; made: number };
export type RecipeBody = {
  /** On a recorded night's copy of a simple meal: what was chosen, no more */
  simple?: boolean;
  /** On one whose number was skipped: the amounts are for one person */
  each?: boolean;
  /** The main one */
  category?: string;
  /** Every one, `category` first, when there are two or more */
  categories?: string[];
  servings?: number;
  handsOnMinutes?: number;
  totalMinutes?: number;
  ingredients: IngredientLine[];
  steps: { id: string; text: string }[];
};
export type ChangeEdit =
  | { op: "add-ingredient"; text: string; at?: number }
  | { op: "replace-ingredient"; line: string; text: string; at?: number }
  | { op: "remove-ingredient"; line: string }
  | { op: "add-step"; text: string }
  | { op: "replace-step"; step: string; text: string }
  | { op: "remove-step"; step: string }
  /** We make it for this many. It sets the size shown, never a line. */
  | { op: "scale"; servings: number }
  /** `all` is every category, `value` first, when there are two or more */
  | { op: "set"; field: "category"; value: string; all?: string[] }
  | {
      op: "set";
      field: "title" | "servings" | "handsOnMinutes" | "totalMinutes";
      value: string | number;
    };

const day = (name: string) => text(name);
const instant = (name: string) => integer(name, { mode: "timestamp_ms" });
const flag = (name: string) =>
  integer(name, { mode: "boolean" }).notNull().default(false);

export const household = sqliteTable(
  "household",
  {
    id: integer().primaryKey(),
    servings: integer(),
    dinnerTime: text("dinner_time"),
    allergiesAnsweredAt: instant("allergies_answered_at"),
  },
  (t) => [
    check("household_one_row", sql`${t.id} = 1`),
    check("household_servings", sql`${t.servings} > 0`),
    check(
      "household_dinner_time",
      sql`${t.dinnerTime} GLOB '[0-2][0-9]:[0-5][0-9]' AND ${t.dinnerTime} < '24:00'`,
    ),
  ],
);

export const foodRules = sqliteTable(
  "food_rules",
  {
    id: integer().primaryKey(),
    kind: text({ enum: ["allergy", "avoid"] }).notNull(),
    food: text().notNull().unique(),
  },
  (t) => [check("food_rules_kind", sql`${t.kind} IN ('allergy','avoid')`)],
);

export const gear = sqliteTable(
  "gear",
  {
    key: text().primaryKey(),
    use: text({
      enum: ["a-lot", "sometimes", "ask-first", "dont-have"],
    }).notNull(),
  },
  (t) => [
    check(
      "gear_use",
      sql`${t.use} IN ('a-lot','sometimes','ask-first','dont-have')`,
    ),
  ],
);

// Categories added in the app. Built-in ones are in code. Recipe data calls one
// of these `own-<id>`, so an id is never given out twice.
export const categories = sqliteTable("categories", {
  id: integer().primaryKey({ autoIncrement: true }),
  label: text().notNull(),
  // The label boiled down, to spot the same name typed another way
  key: text().notNull().unique(),
  sticker: text().$type<StickerId>().notNull(),
  removedAt: instant("removed_at"),
  createdAt: instant("created_at").notNull(),
});

export const sources = sqliteTable(
  "sources",
  {
    id: integer().primaryKey(),
    kind: text({ enum: ["website", "book", "person", "other"] }).notNull(),
    name: text().notNull(),
  },
  (t) => [uniqueIndex("sources_kind_name").on(t.kind, t.name)],
);

export const recipes = sqliteTable(
  "recipes",
  {
    id: integer().primaryKey(),
    title: text().notNull(),
    kind: text({ enum: ["full", "linked", "simple"] })
      .notNull()
      .default("full"),
    sourceId: integer("source_id").references(() => sources.id, {
      onDelete: "set null",
    }),
    sourceDetail: text("source_detail"),
    url: text(),
    sticker: text().$type<StickerId>(),
    stickerMissing: flag("sticker_missing"),
    photo: text(),
    original: text({ mode: "json" }).$type<RecipeBody>().notNull(),
    // The ids of a simple meal's extras, taken only when wanted. A column, as a
    // release from before drops what it doesn't know on a line but keeps ids.
    extraLines: text("extra_lines", { mode: "json" }).$type<string[]>(),
    // What a simple meal's number-and-extras screen opens with next time.
    lastPicks: text("last_picks", { mode: "json" }).$type<Picks>(),
    // The highest line number ever given out, so a correction never reuses one.
    lastLineId: integer("last_line_id").notNull(),
    createdAt: instant("created_at").notNull(),
    // When Claude last looked over its wording.
    lookedAt: instant("looked_at"),
  },
  (t) => [
    uniqueIndex("recipes_url")
      .on(t.url)
      .where(sql`${t.url} IS NOT NULL`),
  ],
);

export const nights = sqliteTable(
  "nights",
  {
    date: day("date").primaryKey(),
    plannedKind: text("planned_kind", {
      enum: ["dinner", "leftovers", "eating-out"],
    }),
    plannedRecipeId: integer("planned_recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    plannedTitle: text("planned_title"),
    locked: flag("locked"),
    actualKind: text("actual_kind", {
      enum: ["made-it", "something-else", "ate-out", "leftovers"],
    }),
    actualRecipeId: integer("actual_recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    actualTitle: text("actual_title"),
    actualSticker: text("actual_sticker").$type<StickerId>(),
    actualMeal: text("actual_meal", { mode: "json" }).$type<RecipeBody>(),
    displaced: text({ enum: ["moved", "dropped"] }),
    rating: text({ enum: ["not-again", "okay", "good", "loved"] }),
    ease: text({ enum: ["easier", "as-promised", "harder"] }),
    tookMinutes: integer("took_minutes"),
    notes: text(),
    listCleared: flag("list_cleared"),
    // A sticker for a special night, such as date night. It stays with the date.
    badge: text().$type<StickerId>(),
    // A simple meal's number and ticks for this night. They count only while the
    // night has that meal: a release from before leaves them when it moves one.
    plannedPicks: text("planned_picks", { mode: "json" }).$type<NightPicks>(),
  },
  (t) => [
    check("nights_date", sql`${t.date} IS date(${t.date})`),
    check(
      "nights_planned_kind",
      sql`${t.plannedKind} IN ('dinner','leftovers','eating-out')`,
    ),
    check(
      "nights_planned",
      sql`CASE WHEN ${t.plannedKind} IS NULL THEN ${t.plannedRecipeId} IS NULL AND ${t.plannedTitle} IS NULL WHEN ${t.plannedKind} = 'dinner' THEN ${t.plannedTitle} IS NOT NULL ELSE 1 END`,
    ),
    check(
      "nights_actual_kind",
      sql`${t.actualKind} IN ('made-it','something-else','ate-out','leftovers')`,
    ),
    check(
      "nights_actual",
      sql`${t.actualKind} IS NOT NULL OR (${t.actualRecipeId} IS NULL AND ${t.actualTitle} IS NULL AND ${t.actualMeal} IS NULL)`,
    ),
    check("nights_displaced", sql`${t.displaced} IN ('moved','dropped')`),
    check(
      "nights_rating",
      sql`${t.rating} IN ('not-again','okay','good','loved')`,
    ),
    check("nights_ease", sql`${t.ease} IN ('easier','as-promised','harder')`),
    check("nights_took_minutes", sql`${t.tookMinutes} > 0`),
    index("nights_planned_recipe").on(t.plannedRecipeId),
    index("nights_actual_recipe").on(t.actualRecipeId),
  ],
);

export const changes = sqliteTable(
  "changes",
  {
    id: integer().primaryKey(),
    // Null once the recipe is deleted: what we changed on a night is still history.
    recipeId: integer("recipe_id").references(() => recipes.id, {
      onDelete: "set null",
    }),
    nightDate: day("night_date").references(() => nights.date, {
      onDelete: "set null",
    }),
    note: text(),
    edit: text({ mode: "json" }).$type<ChangeEdit>(),
    verdict: text({ enum: ["keep", "not-again"] }),
    // Written into the Original since: only words in `note`, for its night.
    folded: flag("folded"),
    createdAt: instant("created_at").notNull(),
  },
  (t) => [
    check("changes_verdict", sql`${t.verdict} IN ('keep','not-again')`),
    check(
      "changes_says_something",
      sql`${t.note} IS NOT NULL OR ${t.edit} IS NOT NULL`,
    ),
    index("changes_recipe").on(t.recipeId),
  ],
);

export const kitchenItems = sqliteTable(
  "kitchen_items",
  {
    id: integer().primaryKey(),
    place: text({ enum: ["fridge", "pantry", "freezer"] }).notNull(),
    name: text().notNull(),
    level: text({ enum: ["have", "low", "out"] }),
    useBy: day("use_by"),
    useBySetByHand: flag("use_by_set_by_hand"),
    frozenQuantity: real("frozen_quantity"),
    frozenUnit: text("frozen_unit"),
    frozenOn: day("frozen_on"),
  },
  (t) => [
    check(
      "kitchen_items_place",
      sql`${t.place} IN ('fridge','pantry','freezer')`,
    ),
    check("kitchen_items_level", sql`${t.level} IN ('have','low','out')`),
    check("kitchen_items_use_by", sql`${t.useBy} IS date(${t.useBy})`),
    check("kitchen_items_frozen_on", sql`${t.frozenOn} IS date(${t.frozenOn})`),
    check(
      "kitchen_items_shape",
      sql`CASE WHEN ${t.place} = 'freezer' THEN ${t.level} IS NULL AND ${t.useBy} IS NULL AND ${t.frozenQuantity} IS NOT NULL AND ${t.frozenQuantity} > 0 AND ${t.frozenOn} IS NOT NULL ELSE ${t.level} IS NOT NULL AND ${t.frozenQuantity} IS NULL AND ${t.frozenUnit} IS NULL AND ${t.frozenOn} IS NULL END`,
    ),
    index("kitchen_items_place_idx").on(t.place),
  ],
);

export const listLines = sqliteTable(
  "list_lines",
  {
    id: integer().primaryKey(),
    nightDate: day("night_date").references(() => nights.date, {
      onDelete: "cascade",
    }),
    name: text().notNull(),
    amount: text(),
    checkedAt: instant("checked_at"),
    createdAt: instant("created_at").notNull(),
  },
  (t) => [
    check(
      "list_lines_dinner_lines_are_checked",
      sql`${t.nightDate} IS NULL OR ${t.checkedAt} IS NOT NULL`,
    ),
    uniqueIndex("list_lines_night_name")
      .on(t.nightDate, t.name)
      .where(sql`${t.nightDate} IS NOT NULL`),
  ],
);

export const claudeCalls = sqliteTable(
  "claude_calls",
  {
    id: integer().primaryKey(),
    at: instant("at").notNull(),
    job: text().notNull(),
    model: text().notNull(),
    inputTokens: integer("input_tokens").notNull(),
    outputTokens: integer("output_tokens").notNull(),
    cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
    cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
    // The most the call could cost until it's settled, then what it did.
    costMicros: integer("cost_micros").notNull(),
    settled: integer({ mode: "boolean" }).notNull().default(true),
  },
  (t) => [
    check("claude_calls_cost", sql`${t.costMicros} >= 0`),
    index("claude_calls_at").on(t.at),
  ],
);
