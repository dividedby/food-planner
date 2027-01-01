// The words for a night, on the Week, the Month and its own page.

import { badgeName } from "@/lib/badges";
import type { getNight } from "@/lib/db/nights";
import type { RecipeRow } from "@/lib/recipes/browse";
import { isLong } from "@/lib/start-by";
import type { StickerId } from "@/lib/stickers";
import { weekdayName } from "@/lib/week";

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

/** Why a move saved nothing, from the address. */
export function unmovedWords(did: string | string[] | undefined) {
  if (did === "move-stale") {
    return "These nights changed since this page was opened, so nothing was moved. This is the latest.";
  }
  if (did === "move-fixed") {
    return "One of those nights can’t be changed, so nothing was moved.";
  }
}

/** What a night's page says was done, from its address and the night now. */
export function nightWords(
  did: string | string[] | undefined,
  date: string,
  night: Night,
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
  return unmovedWords(did) ?? refusedWords(did);
}

/** Why the night's page saved nothing, from its address. */
function refusedWords(did: string | string[] | undefined) {
  if (did === "stale") {
    return "This night changed since this page was opened, so nothing was saved. This is the latest.";
  }
  if (did === "gone") return "That recipe was deleted, so nothing was saved.";
}
