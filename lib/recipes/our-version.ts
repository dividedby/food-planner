import type { ChangeEdit, RecipeBody } from "../db/schema";

export type Version = { title: string; body: RecipeBody };
type Line = RecipeBody["ingredients"][number];
type Change = { id: number; edit: ChangeEdit | null };

const TEXT_FIELDS = ["title", "category"];
const NUMBER_FIELDS = ["servings", "handsOnMinutes", "totalMinutes"];

const replace = (lines: Line[], id: string, text: string) =>
  lines.map((line) => (line.id === id ? { id, text } : line));
const remove = (lines: Line[], id: string) =>
  lines.filter((line) => line.id !== id);

/**
 * Folds the changes over a version, oldest first. An unknown op, or an edit
 * naming a line that isn't there, does nothing.
 */
export function applyChanges(base: Version, changes: Change[]): Version {
  let title = base.title;
  let body = base.body;

  for (const { id, edit } of [...changes].sort((a, b) => a.id - b.id)) {
    const added = (text: string) => ({ id: `c${id}`, text });
    switch (edit?.op) {
      case "add-ingredient":
        body = {
          ...body,
          ingredients: [...body.ingredients, added(edit.text)],
        };
        break;
      case "replace-ingredient":
        body = {
          ...body,
          ingredients: replace(body.ingredients, edit.line, edit.text),
        };
        break;
      case "remove-ingredient":
        body = { ...body, ingredients: remove(body.ingredients, edit.line) };
        break;
      case "add-step":
        body = { ...body, steps: [...body.steps, added(edit.text)] };
        break;
      case "replace-step":
        body = { ...body, steps: replace(body.steps, edit.step, edit.text) };
        break;
      case "remove-step":
        body = { ...body, steps: remove(body.steps, edit.step) };
        break;
      case "set":
        if (edit.field === "title" && typeof edit.value === "string") {
          title = edit.value;
        } else if (
          (TEXT_FIELDS.includes(edit.field) &&
            typeof edit.value === "string") ||
          (NUMBER_FIELDS.includes(edit.field) && typeof edit.value === "number")
        ) {
          body = { ...body, [edit.field]: edit.value };
        }
        break;
    }
  }
  return { title, body };
}

/** The Original plus the changes marked Keep it (ADR 0009). */
export function ourVersion(
  original: Version,
  changes: (Change & { verdict: "keep" | "not-again" | null })[],
): Version {
  return applyChanges(
    original,
    changes.filter((change) => change.verdict === "keep"),
  );
}
