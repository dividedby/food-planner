// The words for the List and its Extras.

import { capital } from "@/lib/allergy/choices";
import type { Checked, CheckedItem, PutBack } from "@/lib/db/check-off";
import type { getList } from "@/lib/db/list";
import { getFood, matchFood } from "@/lib/ingredients";
import type { FoodId } from "@/lib/ingredients/foods";
import {
  writeAmounts,
  writeHeld,
  type Total,
  type Unsure,
  type Wanted,
} from "@/lib/kitchen/list";
import { foodName } from "@/lib/kitchen/stock";
import type { StickerId } from "@/lib/stickers";
import { addDays, weekdayName } from "@/lib/week";
import { leftAlone, nearDay } from "../plan/said";

const AND = new Intl.ListFormat("en");
/** "Limes" and "Chicken fajitas" take "have", as most names ending in s do. */
const isPlural = (words: string) => /s$/i.test(words);

export const dayWords = (date: string, today: string) =>
  date === today ? "Tonight" : nearDay(date, today);

/** One of a food without a unit, as in "1 avocado". */
const single = (food: FoodId, quantity: number, unit: string | null) =>
  !unit && quantity <= 1 ? getFood(food)!.name : foodName(food);

/** An Extra's own sticker, or the wooden spoon. */
export const extraSticker = (name: string): StickerId =>
  matchFood(name)?.sticker ?? "something-else";

/** A tile's button, called such as "Check off limes, 2". */
const tap = (fields: Record<string, string>, ...words: string[]) => ({
  label: `Check off ${words.filter(Boolean).join(", ")}`,
  fields,
});

/** A food or a line to check, as a plate shows it. */
export function plateFood(wanted: Wanted) {
  if ("check" in wanted) {
    const stickerId: StickerId = "something-else";
    return {
      stickerId,
      name: capital(wanted.check),
      amount: "check",
      tap: tap({ line: wanted.check }, wanted.check),
    };
  }
  const { food, amounts } = wanted;
  const [first, ...rest] = amounts.parts;
  const name =
    first && !("typed" in first) && !rest.length && !amounts.some
      ? single(food, first.quantity, first.unit)
      : foodName(food);
  const amount = writeAmounts(amounts);
  return {
    stickerId: getFood(food)!.sticker,
    name: capital(name),
    amount,
    tap: tap({ food }, name, amount),
  };
}

type Listed = ReturnType<typeof getList>;

/** An Extra, as its plate shows it. */
export function extraFood(extra: Listed["extras"][number]) {
  const { id, name, createdAt } = extra;
  const amount = extra.amount ?? "";
  const fields = { extra: String(id), made: String(createdAt.getTime()) };
  return {
    stickerId: extraSticker(name),
    name: capital(name),
    amount,
    tap: tap(fields, name, amount),
  };
}

/** A food in the basket, by one of it when that's all there is. */
export function basketFood({ key, name, amount }: Listed["basket"][number]) {
  const food = getFood(key);
  return { key, amount, name: food && amount === "1" ? food.name : name };
}

/** "Limes are in the basket." or "4 things are in the basket." */
function basketSays(items: readonly { name: string }[], where: string) {
  const [first] = items;
  const many = items.length > 1;
  const subject = many ? `${items.length} things` : capital(first.name);
  return `${subject} ${many || isPlural(first.name) ? "are" : "is"} ${where}.`;
}

/** What another check-off keeps in the basket after an Undo, or nothing. */
function stillIn(items: readonly { name: string }[]) {
  if (!items.length) return "";
  const names = items.map((item) => item.name);
  const many = names.length > 1 || isPlural(names[0]);
  const [were, are] = many ? ["were", "they’re"] : ["was", "it’s"];
  return `${capital(AND.format(names))} ${were} checked off more than once, so ${are} still in the basket.`;
}

/**
 * What the List says of a check-off, its Undo or a Put back, from its address.
 * `record` is what's remembered of it, and `basket` what's in there now.
 */
export function checkedWords(
  did: string | string[] | undefined,
  record: Checked | PutBack | undefined,
  basket: Listed["basket"],
) {
  if (did !== "checked" && did !== "taken" && did !== "back") return;
  // Forgotten, as after a restart.
  if (!record) return TOO_LATE;

  if (record.kind === "back") {
    if (did !== "back") return;
    return [
      basketSays([record], "out of the basket"),
      record.kept && leftAlone(record.name, "changed since"),
      record.stays && "The kitchen stays as it is.",
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (did === "checked") {
    const items = record.items.filter((item) => !item.back);
    return items.length ? basketSays(items, "in the basket") : undefined;
  }
  if (did === "taken" && record.items.every((item) => item.back)) {
    const isIn = ({ key }: CheckedItem) =>
      basket.some((one) => one.key === key);
    const out = record.items.filter((item) => !isIn(item));
    const kept = record.items.filter((item) => item.back!.kept);
    return [
      out.length && basketSays(out, "out of the basket"),
      stillIn(record.items.filter(isIn)),
      leftAlone(
        kept.map((item) => item.name),
        "changed since",
      ),
    ]
      .filter(Boolean)
      .join(" ");
  }
}

/** "Tuesday needs 2 lb." Nothing when no dinner says how much. */
export function freezeWords(
  { dates, amount }: NonNullable<CheckedItem["freeze"]>,
  today: string,
) {
  if (!dates.length || !amount) return "";
  const days = AND.format(dates.map((date) => dayWords(date, today)));
  return `${days} ${dates.length > 1 ? "need" : "needs"} ${amount}.`;
}

/** "Limes: 4 in all, for Fajitas and Soup." */
export function totalWords(food: FoodId, { amounts, dinners, extras }: Total) {
  const written = writeAmounts(amounts);
  const inAll = written ? `${written} in all, ` : "";
  const uses = AND.format([...dinners, ...(extras ? ["Extras"] : [])]);
  return `${capital(foodName(food))}: ${inAll}for ${uses}.`;
}

/** "In the freezer: 1 lb chicken thighs. This needs 4." */
export function freezerWords({ held, need }: Unsure) {
  const frozen = held.flatMap(({ food, amounts }) => {
    const [first] = amounts;
    const name = single(food, first.quantity, first.unit);
    return `${AND.format(amounts.map(writeHeld))} ${name}`;
  });
  return `In the freezer: ${AND.format(frozen)}. This needs ${writeAmounts(need)}.`;
}

export const NO_INGREDIENTS = "No ingredients are listed for this one.";

type Passed = ReturnType<typeof getList>["passed"][number];

/** "Monday’s fajitas have passed. Limes weren’t bought." */
export function passedWords({ date, title, missing }: Passed, today: string) {
  // A week ago is the same weekday as today.
  const last = date <= addDays(today, -7) ? "Last " : "";
  const have = isPlural(title) ? "have" : "has";
  const passed = `${last}${weekdayName(date)}’s ${title} ${have} passed.`;
  const names = [
    ...new Set(
      missing.map((one) => ("check" in one ? one.check : foodName(one.food))),
    ),
  ];
  if (!names.length) return passed;
  const many = names.length > 1 || isPlural(names[0]);
  const were = many ? "weren’t" : "wasn’t";
  return `${passed} ${capital(AND.format(names))} ${were} bought.`;
}

type Dropped = { title: string; date: string };

const TOO_LATE = "It’s too late to undo that.";

/**
 * What the List says was done, from its address. `dropped` is what's remembered
 * of the Drop it names, and `undone` whether that's been put back.
 */
export function listWords(
  did: string | string[] | undefined,
  dropped: (Dropped & { undone: boolean }) | undefined,
  today: string,
) {
  if (did === "stale") {
    return "This night changed since this page was opened, so nothing was dropped. This is the latest.";
  }
  if (did === "fixed") {
    return "That night can’t be changed, so nothing was dropped.";
  }
  if (did === "cleared") return "Cleared.";
  if (did === "late") return TOO_LATE;

  if (did === "dropped") {
    if (!dropped) return TOO_LATE;
    return dropped.undone ? undefined : `Dropped ${dropped.title}.`;
  }
  if (!dropped) return;
  const { title, date } = dropped;
  const day = dayWords(date, today);
  const night = day === "Tonight" ? "tonight" : `on ${day}`;
  if (did === "undone" && dropped.undone) return `${title} is back ${night}.`;
  if (did === "not-gone") {
    return `${title} was deleted, so it wasn’t put back.`;
  }
  const subject = day === "Tonight" ? "Tonight" : day;
  if (did === "not-taken") {
    return `${subject} has been planned or recorded since, so ${title} wasn’t put back.`;
  }
  if (did === "not-fixed") {
    return `${subject} can’t be changed now, so ${title} wasn’t put back.`;
  }
}

/** What's said after "Add something". */
export function addedWords(name: string) {
  return `${capital(name)} ${isPlural(name) ? "are" : "is"} on the List.`;
}
export const ALREADY_ADDED =
  "That was added before, and isn’t on the List now.";
