// "Make this the original" (ADR 0009 amendment), worked out here and saved by
// `makeOriginal`. Our kept changes are written into the Original, so our version
// reads the same before and after, and no amount is rewritten.

import { isDeepStrictEqual } from "node:util";
import type { ChangeEdit, RecipeBody } from "../db/schema";
import { categoryIds, type Category, type Verdict } from "./categories";
import { describeChanges } from "./changes";
import { ourSize, ourVersion, type Version } from "./our-version";

type Change = {
  id: number;
  nightDate: string | null;
  edit: ChangeEdit | null;
  note: string | null;
  verdict: Verdict | null;
  createdAt: Date;
};
type Recipe = { title: string; original: RecipeBody };

/** Where a recipe came from is known only by its source and address. */
export const typedByHand = ({
  url,
  source,
}: {
  url: string | null;
  source: { kind: string } | null;
}) => !url && source?.kind !== "website" && source?.kind !== "other";

/** Typed by hand, with at least one kept change to write into the Original. */
export function canMakeOriginal(
  recipe: Recipe & Parameters<typeof typedByHand>[0],
  changes: Change[],
) {
  const base = { title: recipe.title, body: recipe.original };
  // A size of ours stays a change, and an idle one has nothing to write.
  const sizes = new Set(
    changes.filter(({ edit }) => edit?.op === "scale").map(({ id }) => id),
  );
  return (
    typedByHand(recipe) &&
    describeChanges(base, changes, []).some(
      ({ id, words, verdict, idle }) =>
        verdict === "keep" && words && !idle && !sizes.has(id),
    )
  );
}

function renamed(edit: ChangeEdit, ids: Map<string, string>): ChangeEdit {
  if ("line" in edit && ids.has(edit.line)) {
    return { ...edit, line: ids.get(edit.line)! };
  }
  if ("step" in edit && ids.has(edit.step)) {
    return { ...edit, step: ids.get(edit.step)! };
  }
  return edit;
}

/** What a version says, whatever order its lines are in. */
function said({ title, body }: Version, ids = new Map<string, string>()) {
  const { servings, handsOnMinutes, totalMinutes } = body;
  const lines = (list: RecipeBody["ingredients"]) =>
    Object.fromEntries(
      list.map(({ id, text, at }) => [
        ids.get(id) ?? id,
        [text, at ?? servings],
      ]),
    );
  return {
    title,
    categories: categoryIds(body),
    servings,
    handsOnMinutes,
    totalMinutes,
    ingredients: lines(body.ingredients),
    steps: lines(body.steps),
  };
}

/** The version with this change kept too. */
const keptToo = (base: Version, changes: Change[], id: number) =>
  ourVersion(
    base,
    changes.map((one) =>
      one.id === id ? { ...one, verdict: "keep" as const } : one,
    ),
  );

/**
 * The new title and Original, the ids our added lines take, and what becomes of
 * the changes: `updates` to rows, and `notes` to add.
 *
 * A kept change is folded: its row keeps only its words, marked `folded`, for
 * the night it was noted on. Rows stay so their ids are never given out again.
 * Our size and our notes stay. A change that isn't kept stays as it is while it
 * reads the same, and would do the same if kept. Otherwise it becomes a note
 * with its words, which can't rewrite a line later.
 */
export function madeOriginal(
  recipe: Recipe & { lastLineId: number },
  changes: Change[],
  categories: Category[],
) {
  const base = { title: recipe.title, body: recipe.original };
  const ours = ourVersion(base, changes);
  const { servings } = ours.body;

  let { lastLineId } = recipe;
  const had = new Set(
    [...recipe.original.ingredients, ...recipe.original.steps].map(
      (line) => line.id,
    ),
  );
  const ids = new Map<string, string>();
  const numbered = <T extends { id: string }>(lines: T[], prefix: string) =>
    lines.map((line) => {
      if (had.has(line.id)) return line;
      const id = `${prefix}${++lastLineId}`;
      ids.set(line.id, id);
      return { ...line, id };
    });
  const original: RecipeBody = {
    ...ours.body,
    ingredients: numbered(ours.body.ingredients, "i").map(
      // A size that's what the recipe serves says nothing.
      ({ at, ...line }) => ({ ...line, ...(at && at !== servings && { at }) }),
    ),
    steps: numbered(ours.body.steps, "s"),
  };
  const next = { title: ours.title, body: original };

  const size = ourSize(changes)?.id;
  const rows = new Map(changes.map((change) => [change.id, change]));
  const updates: {
    id: number;
    set: Partial<Omit<Change, "id">> & { folded?: boolean };
  }[] = [];
  const notes: Omit<Change, "id" | "edit">[] = [];

  for (const { id, words, idle } of describeChanges(
    base,
    changes,
    categories,
  )) {
    const change = rows.get(id)!;
    const { edit, note, verdict, nightDate, createdAt } = change;
    // A note, or a change from a later release, stays as it is.
    if (!edit || !words) continue;

    if (verdict === "keep") {
      if (id === size) continue;
      // Its note is read for allergies, so it stays.
      if (note && !nightDate) {
        updates.push({ id, set: { edit: null } });
        continue;
      }
      const set = { edit: null, note: words, verdict: null, folded: true };
      updates.push({ id, set });
      if (note) notes.push({ nightDate, note, verdict, createdAt });
      continue;
    }

    const moved = { ...change, edit: renamed(edit, ids) };
    const [after] = describeChanges(next, [moved], categories);
    const same =
      after.words === words &&
      after.idle === idle &&
      isDeepStrictEqual(
        said(keptToo(base, changes, id), ids),
        said(keptToo(next, [moved], id)),
      );
    if (!same) {
      const both = note ? `${words}\n${note}` : words;
      updates.push({ id, set: { edit: null, note: both } });
    } else if (moved.edit !== edit) {
      updates.push({ id, set: { edit: moved.edit } });
    }
  }
  return {
    title: ours.title,
    original,
    lastLineId,
    ids,
    updates,
    notes,
  };
}
