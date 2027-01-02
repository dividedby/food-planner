import type { Note } from "../allergy/words";
import { normalise } from "../ingredients/match";
import type { Group, RecipeStock } from "../kitchen/stock";
import { RATINGS, type Rating } from "../rating";
import type { StickerId } from "../stickers";
import { shownCategories, type Category } from "./categories";

/** A recipe as the Recipes list shows it. */
export type RecipeRow = {
  id: number;
  /** Its createdAt in ms, as a deleted recipe's id can be given out again */
  made: number;
  kind: "full" | "linked" | "simple";
  title: string;
  /** Every id, main first, including any that aren't shown */
  categories: string[];
  sticker: StickerId | null;
  /** Start to finish, including waiting */
  totalMinutes?: number;
  /** The worst of what the allergy check found */
  warning?: Note;
  /** How the kitchen stands for it. Left out while the kitchen is empty. */
  stock?: RecipeStock;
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

const HEADINGS: [Group, string][] = [
  ["everything", "We have everything"],
  ["few", "Just need a thing or two"],
  ["rest", "Everything else"],
];

/** The rows under each heading, in their order, with empty ones left out. */
export function groupRecipes(rows: RecipeRow[]) {
  return HEADINGS.map(([group, heading]) => ({
    group,
    heading,
    rows: rows.filter((row) => row.stock?.group === group),
  })).filter((found) => found.rows.length > 0);
}
