// Our changes in plain words.

import type { ChangeEdit } from "../db/schema";
import {
  BUILT_IN,
  categoryIds,
  duration,
  type Category,
  type Verdict,
} from "./categories";
import { ourSize, ourVersion, staleChanges, type Version } from "./our-version";

type Change = {
  id: number;
  edit: ChangeEdit | null;
  note: string | null;
  verdict: Verdict | null;
};

const quote = (text: string) => `“${text}”`;

/** The size an ingredient's amounts are for, when the recipe makes another. */
const sized = ({ text, at }: { text: string; at?: number }) =>
  quote(text) + (at ? ` (for ${at})` : "");

// Names every one, removed ones too: it's what we did.
function cookedAs(ids: string[], categories: Category[]) {
  const names = ids.flatMap(
    (id) => categories.find((category) => category.id === id)?.label ?? [],
  );
  return names.length
    ? `Cooked as: ${names.join(", ")}`
    : "Changed how it’s cooked";
}

/** `was` is the line being replaced or removed, when it can still be found. */
function words(
  edit: ChangeEdit,
  was: string | undefined,
  categories: Category[],
) {
  switch (edit.op) {
    case "add-ingredient":
      return `Added ${sized(edit)}`;
    case "replace-ingredient":
      return was
        ? `Swapped ${quote(was)} for ${sized(edit)}`
        : `Swapped an ingredient for ${sized(edit)}`;
    case "remove-ingredient":
      return `Left out ${was ? quote(was) : "an ingredient"}`;
    case "add-step":
      return `Added the step ${quote(edit.text)}`;
    case "replace-step":
      return was
        ? `Changed the step ${quote(was)} to ${quote(edit.text)}`
        : `Changed a step to ${quote(edit.text)}`;
    case "remove-step":
      return was ? `Left out the step ${quote(was)}` : "Left out a step";
    case "scale":
      return `Make it for ${edit.servings}`;
    case "set":
      switch (edit.field) {
        case "title":
          return `Renamed it ${quote(String(edit.value))}`;
        case "category": {
          const set = { category: edit.value, categories: edit.all };
          return cookedAs(categoryIds(set), categories);
        }
        case "servings":
          return `Serves ${edit.value}`;
        case "handsOnMinutes":
          return `Hands-on time: ${duration(Number(edit.value))}`;
        case "totalMinutes":
          return `Total time: ${duration(Number(edit.value))}`;
      }
  }
}

/** Oldest first. `idle` says why a change does nothing now. */
export function describeChanges(
  original: Version,
  changes: Change[],
  categories = BUILT_IN,
) {
  const stale = new Set(staleChanges(original, changes));
  const size = ourSize(changes);
  const { servings } = ourVersion(original, changes).body;
  const idle = ({ id, edit, verdict }: Change) => {
    if (stale.has(id)) return "This change no longer fits: its line is gone.";
    if (edit?.op !== "scale" || verdict !== "keep") return undefined;
    if (id !== size?.id) return "A newer size replaces this.";
    return servings
      ? undefined
      : "Does nothing now: the recipe doesn’t say how many it serves.";
  };
  return [...changes]
    .sort((a, b) => a.id - b.id)
    .map((change) => {
      const { id, edit, note, verdict } = change;
      const earlier = changes.filter((other) => other.id < id);
      const named =
        edit && ("line" in edit ? edit.line : "step" in edit && edit.step);
      const was = [ourVersion(original, earlier), original]
        .flatMap(({ body }) => [...body.ingredients, ...body.steps])
        .find((line) => line.id === named)?.text;
      return {
        id,
        words: edit ? words(edit, was, categories) : null,
        note,
        verdict,
        idle: idle(change),
      };
    });
}
