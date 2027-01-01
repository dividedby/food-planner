// Our changes in plain words.

import type { ChangeEdit } from "../db/schema";
import { categoryLabel, duration, type Verdict } from "./categories";
import { ourVersion, staleChanges, type Version } from "./our-version";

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

/** `was` is the line being replaced or removed, when it can still be found. */
function words(edit: ChangeEdit, was: string | undefined) {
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
    case "set":
      switch (edit.field) {
        case "title":
          return `Renamed it ${quote(String(edit.value))}`;
        case "category":
          return `Cooked as: ${categoryLabel(String(edit.value))}`;
        case "servings":
          return `Serves ${edit.value}`;
        case "handsOnMinutes":
          return `Hands-on time: ${duration(Number(edit.value))}`;
        case "totalMinutes":
          return `Total time: ${duration(Number(edit.value))}`;
      }
  }
}

/** Oldest first. `stale` means its line is gone, so it does nothing now. */
export function describeChanges(original: Version, changes: Change[]) {
  const stale = new Set(staleChanges(original, changes));
  return [...changes]
    .sort((a, b) => a.id - b.id)
    .map(({ id, edit, note, verdict }) => {
      const earlier = changes.filter((change) => change.id < id);
      const named =
        edit && ("line" in edit ? edit.line : "step" in edit && edit.step);
      const was = [ourVersion(original, earlier), original]
        .flatMap(({ body }) => [...body.ingredients, ...body.steps])
        .find((line) => line.id === named)?.text;
      return {
        id,
        words: edit ? words(edit, was) : null,
        note,
        verdict,
        stale: stale.has(id),
      };
    });
}
