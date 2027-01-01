import type { Note } from "../allergy/words";
import { normalise } from "../ingredients/match";
import { RATINGS, type Rating } from "../rating";
import type { StickerId } from "../stickers";
import { shownCategories, type Category } from "./categories";

/** A recipe as the Recipes list shows it. */
export type RecipeRow = {
  id: number;
  title: string;
  /** Every id, main first, including any that aren't shown */
  categories: string[];
  sticker: StickerId | null;
  /** The worst of what the allergy check found */
  warning?: Note;
  source: { id: number; name: string } | null;
  /** From the latest night it was rated */
  rating: Rating | null;
};

export type Filters = {
  q?: string;
  category?: string;
  sourceId?: number;
  rating?: Rating;
};

/** The search and filters in the address. Anything unknown is ignored. */
export function readFilters(
  params: Record<string, string | string[] | undefined>,
  categories: Category[],
): Filters {
  const one = (name: string) => {
    const value = params[name];
    return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
  };
  const q = one("q").slice(0, 200);
  const category = one("category");
  const source = one("source");
  const rating = one("rating");
  return {
    ...(q && { q }),
    ...(shownCategories([category], categories).length && { category }),
    ...(/^\d{1,9}$/.test(source) && { sourceId: Number(source) }),
    ...(Object.hasOwn(RATINGS, rating) && { rating: rating as Rating }),
  };
}

export function filterRecipes(
  rows: RecipeRow[],
  { q, category, sourceId, rating }: Filters,
) {
  const words = normalise(q ?? "")
    .split(" ")
    .filter(Boolean);
  return rows.filter((row) => {
    const title = normalise(row.title);
    return (
      words.every((word) => title.includes(word)) &&
      (!category || row.categories.includes(category)) &&
      (!sourceId || row.source?.id === sourceId) &&
      (!rating || row.rating === rating)
    );
  });
}
