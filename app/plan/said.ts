// The words for a night, on the Week, the Month and its own page.

import { capital, ruleName } from "@/lib/allergy/choices";
import { badgeName } from "@/lib/badges";
import type { getNight, rateNight } from "@/lib/db/nights";
import type { nightChanges } from "@/lib/db/recipes";
import { getFood, matchFood } from "@/lib/ingredients";
import { writeAmounts, type Thaw } from "@/lib/kitchen/list";
import type { RecipeRow } from "@/lib/recipes/browse";
import { isLong } from "@/lib/start-by";
import type { StickerId } from "@/lib/stickers";
import { addDays, isPlanDay, longDay, weekdayName } from "@/lib/week";

type Night = ReturnType<typeof getNight>;

/**
 * What's planned on a night, as it's shown, or nothing when it's open. `recipe`
 * is the planned one, left out once it's deleted.
 */
export function plannedMeal(
  night: Night,
  recipe: RecipeRow | undefined,
): { stickerId: StickerId; name: string } | undefined {
  switch (night?.plannedKind) {
    case "leftovers":
      return { stickerId: "leftovers", name: "Leftovers" };
    case "eating-out":
      return { stickerId: "ate-out", name: "Eating out" };
    case "dinner":
      return {
        stickerId: recipe?.sticker ?? "something-else",
        name: recipe?.title ?? night.plannedTitle!,
      };
  }
}

/** What really happened on a night, as it's shown, once it's recorded. */
export function recordedMeal(
  night: Night,
): { stickerId: StickerId; name: string } | undefined {
  switch (night?.actualKind) {
    case "made-it":
    case "something-else":
      return {
        stickerId: night.actualSticker ?? "something-else",
        name: night.actualTitle ?? "Something else",
      };
    case "leftovers":
      return { stickerId: "leftovers", name: "Leftovers" };
    case "ate-out":
      return { stickerId: "ate-out", name: "Ate out" };
  }
}

/**
 * A night on the Week and the Month: what happened once recorded, otherwise the
 * plan. `recipe` is as for `plannedMeal`.
 */
export function shownMeal(night: Night, recipe: RecipeRow | undefined) {
  const happened = recordedMeal(night);
  const meal = happened ?? plannedMeal(night, recipe);
  // The warning is the planned dinner's, so it goes once something happened.
  const warning = meal && !happened ? recipe?.warning : undefined;
  return { meal, warning };
}

/** Whether a recorded night's plan was for something else. */
export function notAsPlanned(night: Night) {
  switch (night?.plannedKind) {
    case "dinner":
      return night.actualKind !== "made-it";
    case "leftovers":
      return night.actualKind !== "leftovers";
    case "eating-out":
      return night.actualKind !== "ate-out";
    default:
      return false;
  }
}

/** What Rate a meal asks beyond the rating and the note. */
export const asks = (night: Night) => ({
  // Only one of our recipes says how easy it is. A simple meal says nothing.
  ease: Boolean(night?.actualMeal && !night.actualMeal.simple),
  // Only something cooked takes time.
  took:
    night?.actualKind === "made-it" || night?.actualKind === "something-else",
});

export const howDidHeading = (date: string, today: string) =>
  `How did ${date === today ? "tonight" : weekdayName(date)} go?`;

/** A night to come: its weekday within seven days, otherwise its date. */
export const nearDay = (date: string, today: string) =>
  date >= today && date <= addDays(today, 6)
    ? weekdayName(date)
    : longDay(date, today);

/** "Was it as easy as it said?" */
export const EASE: Record<
  NonNullable<NonNullable<Parameters<typeof rateNight>[2]>["ease"]>,
  { answer: string; said: string }
> = {
  easier: { answer: "Easier", said: "Easier than it said" },
  "as-promised": { answer: "As promised", said: "As easy as it said" },
  harder: { answer: "Harder", said: "Harder than it said" },
};

/** What's said of a night with no meal to show. */
export const emptyWords = (canPick: boolean) =>
  canPick ? "Pick a dinner" : "Nothing planned";

/**
 * How long the planned dinner takes, when it's a long one that's still to be
 * cooked. `recipe` is as for `plannedMeal`.
 */
export function longDinner(
  night: Night,
  recipe: RecipeRow | undefined,
  today: string,
) {
  if (night?.plannedKind !== "dinner" || night.actualKind) return;
  if (night.date >= today && isLong(recipe?.totalMinutes)) {
    return recipe.totalMinutes;
  }
}

/**
 * What's said on the Week after a save, from the night as it is now. `day` is
 * what to call it.
 */
export function savedWords(
  night: Night,
  recipe: RecipeRow | undefined,
  day = night && weekdayName(night.date),
) {
  if (!night) return;
  const meal = plannedMeal(night, recipe);
  if (!meal) return `${day} is open again.`;
  const name =
    night.plannedKind === "dinner" ? meal.name : meal.name.toLowerCase();
  return `${day}: ${name}.`;
}

/** "1 avocado", "2 avocados", or "avocados" when it can't be said how many. */
function thawFood({ food, amounts }: Thaw) {
  const amount = writeAmounts(amounts);
  const [first] = amounts.parts;
  const one =
    amounts.parts.length === 1 &&
    !("typed" in first) &&
    !first.unit &&
    first.quantity <= 1;
  // The name a cook would say: "shrimp", not "shrimps".
  const name = one ? getFood(food)!.name : ruleName(`food:${food}`);
  return amount ? `${amount} ${name}` : name;
}

/** The Week's note, the day before a dinner that uses the freezer. */
export function thawWords(thaw: readonly Thaw[], title: string) {
  const foods = new Intl.ListFormat("en").format(thaw.map(thawFood));
  return `Thaw for tomorrow: ${foods}, for ${title}.`;
}

/** Why a move saved nothing, from the address. */
export function unmovedWords(did: string | string[] | undefined) {
  if (did === "move-stale") {
    return "These nights changed since this page was opened, so nothing was moved. This is the latest.";
  }
  if (did === "move-fixed") {
    return "One of those nights can’t be changed, so nothing was moved.";
  }
}

/**
 * What a night's page says was done, from its address and the night now.
 * `after` is what a recorded night needs: the planned recipe, as for
 * `plannedMeal`, and where its dinner was said to go.
 */
export function nightWords(
  did: string | string[] | undefined,
  date: string,
  night: Night,
  after?: {
    recipe?: RecipeRow;
    to?: string | string[];
    today: string;
  },
) {
  if (did === "lock") {
    return night?.locked
      ? "Locked. It stays as it is until you unlock it."
      : "Unlocked.";
  }
  if (did === "special") {
    const badge = night?.badge ? badgeName(night.badge) : "not special";
    return `${weekdayName(date)}: ${badge}.`;
  }
  return (
    unmovedWords(did) ??
    refusedWords(did) ??
    recordWords(did, night, after?.recipe, after?.to, after?.today)
  );
}

/** What's said of saying how a night went, once the night bears it out. */
function recordWords(
  did: string | string[] | undefined,
  night: Night,
  recipe: RecipeRow | undefined,
  to: string | string[] | undefined,
  today = "",
) {
  if (did === "taken") {
    return "That night isn’t open any more, so nothing was changed.";
  }
  const happened = recordedMeal(night);
  if (did === "undone") {
    return happened
      ? undefined
      : "Undone. Nothing is recorded for this night now.";
  }
  if (!night || !happened) return;
  if (did === "recorded") {
    return `${weekdayName(night.date)}: ${happened.name}.`;
  }
  if (did === "rated" || did === "noted") return "Saved.";
  const dinner = plannedMeal(night, recipe)?.name;
  if (did === "dropped" && night.displaced === "dropped") {
    return `Dropped ${dinner}.`;
  }
  if (did === "moved" && night.displaced === "moved") {
    if (typeof to !== "string" || !isPlanDay(to)) return;
    return `${dinner} is on ${nearDay(to, today)}.`;
  }
}

/** Why the night's page saved nothing, from its address. */
function refusedWords(did: string | string[] | undefined) {
  if (did === "stale") {
    return "This night changed since this page was opened, so nothing was saved. This is the latest.";
  }
  if (did === "gone") return "That recipe was deleted, so nothing was saved.";
}

type Param = string | string[] | undefined;

/**
 * "Milk changed since, so it was left as it is.", or nothing. Only foods Picnic
 * knows are named, as every row it asks about is one.
 */
export function leftAlone(sent: Param, why: string) {
  const names = [
    ...new Set(
      [sent ?? []]
        .flat()
        .filter((name) => matchFood(name))
        .map(capital),
    ),
  ];
  if (!names.length) return "";
  const many = names.length > 1 || /s$/i.test(names[0]);
  const left = many ? "they were left as they are" : "it was left as it is";
  return `${new Intl.ListFormat("en").format(names)} ${why}, so ${left}.`;
}

/** What saving What’s left came to, from the address. */
export function kitchenWords(done: Param, kept: Param, unchecked: Param) {
  return [
    done === "updated" && "Kitchen updated.",
    leftAlone(kept, "changed since"),
    leftAlone(unchecked, "couldn’t be checked"),
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * The changes noted for a night that its meal had to leave out, by the ids in
 * the address. `noted` is that night's changes, so no other id counts.
 */
export function leftOutWords(
  out: Param,
  noted: ReturnType<typeof nightChanges>,
) {
  if (typeof out !== "string") return "";
  const ids = out.split(",").map(Number);
  const names = noted
    .filter((change) => ids.includes(change.id))
    .map((change) => change.words ?? `“${change.note}”`);
  return names.length
    ? `Left out, because the recipe changed since: ${names.join("; ")}.`
    : "";
}
