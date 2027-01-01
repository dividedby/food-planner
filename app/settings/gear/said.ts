import { GEAR, GEAR_KEYS, USES, type GearUse } from "@/lib/gear";

/**
 * The words for a save, from the address. The names and answers come from what's
 * stored, so nothing in the address is repeated back.
 */
export function whatHappened(
  saved: string | string[] | undefined,
  stored: Record<string, GearUse>,
) {
  if (typeof saved !== "string") return;
  if (!saved) return "Nothing changed, so nothing was saved.";
  const named = saved.split(",");
  // Each answer once, since all sixteen pieces can be saved together.
  const answers = Object.entries(USES).flatMap(([use, label]) => {
    const pieces = GEAR_KEYS.filter(
      (key) => named.includes(key) && stored[key] === use,
    ).map((key) => GEAR[key]);
    return pieces.length ? [`${label}: ${pieces.join(", ")}.`] : [];
  });
  if (answers.length) return `Saved. ${answers.join(" ")}`;
}
