// The words for a planned night, on the Week and on its own page.

import type { getNight } from "@/lib/db/nights";
import type { RecipeRow } from "@/lib/recipes/browse";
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

/** What's said on the Week after a save, from the night as it is now. */
export function savedWords(night: Night, recipe: RecipeRow | undefined) {
  if (!night) return;
  const day = weekdayName(night.date);
  const meal = plannedMeal(night, recipe);
  if (!meal) return `${day} is open again.`;
  const name =
    night.plannedKind === "dinner" ? meal.name : meal.name.toLowerCase();
  return `${day}: ${name}.`;
}

/** Why the night's page saved nothing, from its address. */
export function refusedWords(did: string | string[] | undefined) {
  if (did === "stale") {
    return "This night changed since this page was opened, so nothing was saved. This is the latest.";
  }
  if (did === "gone") return "That recipe was deleted, so nothing was saved.";
}
