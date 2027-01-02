import type { ChangeEdit, RecipeBody } from "../db/schema";
import { categoryIds, withCategories } from "./categories";

export type Version = { title: string; body: RecipeBody };
type Line = RecipeBody["ingredients"][number];
type Change = { id: number; edit: ChangeEdit | null };
type Verdicted = Change & { verdict: "keep" | "not-again" | null };

const NUMBER_FIELDS = ["servings", "handsOnMinutes", "totalMinutes"];

const written = (id: string, text: string, at?: number): Line => ({
  id,
  text,
  ...(at && { at }),
});
const replace = (lines: Line[], line: Line) =>
  lines.map((old) => (old.id === line.id ? line : old));
const remove = (lines: Line[], id: string) =>
  lines.filter((line) => line.id !== id);

/** False for an edit naming a line the version doesn't have. */
export function fits(body: RecipeBody, edit: ChangeEdit) {
  const [lines, id] =
    "line" in edit
      ? [body.ingredients, edit.line]
      : "step" in edit
        ? [body.steps, edit.step]
        : [];
  return !lines || lines.some((line) => line.id === id);
}

/**
 * Folds the changes over a version, oldest first. An unknown op, or an edit
 * naming a line that isn't there, does nothing.
 */
export function applyChanges(base: Version, changes: Change[]): Version {
  let title = base.title;
  let body = base.body;

  for (const { id, edit } of [...changes].sort((a, b) => a.id - b.id)) {
    const added = (text: string, at?: number) => written(`c${id}`, text, at);
    switch (edit?.op) {
      case "add-ingredient":
        body = {
          ...body,
          ingredients: [...body.ingredients, added(edit.text, edit.at)],
        };
        break;
      case "replace-ingredient":
        body = {
          ...body,
          ingredients: replace(
            body.ingredients,
            written(edit.line, edit.text, edit.at),
          ),
        };
        break;
      case "remove-ingredient":
        body = { ...body, ingredients: remove(body.ingredients, edit.line) };
        break;
      case "add-step":
        body = { ...body, steps: [...body.steps, added(edit.text)] };
        break;
      case "replace-step":
        body = {
          ...body,
          steps: replace(body.steps, written(edit.step, edit.text)),
        };
        break;
      case "remove-step":
        body = { ...body, steps: remove(body.steps, edit.step) };
        break;
      case "set":
        if (edit.field === "title") {
          if (typeof edit.value === "string") title = edit.value;
        } else if (edit.field === "category") {
          // The set wins whole. Without `all`, it's the one.
          if (typeof edit.value === "string") {
            const set = { category: edit.value, categories: edit.all };
            body = withCategories(body, categoryIds(set));
          }
        } else if (
          NUMBER_FIELDS.includes(edit.field) &&
          typeof edit.value === "number"
        ) {
          body = { ...body, [edit.field]: edit.value };
        }
        break;
    }
  }
  return { title, body };
}

/**
 * The kept change that says how many we make it for. The latest wins. Folding
 * skips it: the lines stay as written, and it only sets the size shown.
 */
export function ourSize(changes: Verdicted[]) {
  const [latest] = changes
    .flatMap(({ id, edit, verdict }) =>
      edit?.op === "scale" && verdict === "keep"
        ? [{ id, servings: edit.servings }]
        : [],
    )
    .sort((a, b) => b.id - a.id);
  return latest;
}

/**
 * The kept change that has this ingredient line in our own words: the latest
 * to add or replace it. Only for a line our version has.
 */
export function wordedBy<T extends Verdicted>(changes: T[], line: string) {
  return changes
    .filter(
      ({ id, edit, verdict }) =>
        verdict === "keep" &&
        ((edit?.op === "add-ingredient" && line === `c${id}`) ||
          (edit?.op === "replace-ingredient" && edit.line === line)),
    )
    .sort((a, b) => b.id - a.id)[0];
}

/** The Original plus the changes marked Keep it (ADR 0009). */
export function ourVersion(original: Version, changes: Verdicted[]): Version {
  return applyChanges(
    original,
    changes.filter((change) => change.verdict === "keep"),
  );
}

/**
 * The changes that folding would skip, because their line isn't in our version
 * at that point. Not again changes are judged as if they came at their turn.
 */
export function staleChanges(
  original: Version,
  changes: Verdicted[],
): number[] {
  return changes
    .filter(({ id, edit }) => {
      const earlier = changes.filter((change) => change.id < id);
      return edit && !fits(ourVersion(original, earlier).body, edit);
    })
    .map((change) => change.id);
}

/** The notes on kept changes, which the allergy check reads too. */
export const keptNotes = (changes: (Verdicted & { note: string | null })[]) =>
  changes.flatMap(({ id, note, verdict }) =>
    verdict === "keep" && note ? [{ id: String(id), text: note }] : [],
  );
