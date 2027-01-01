import { capital, ruleName } from "@/lib/allergy/choices";

/**
 * The words for a button or a removal, from the address. Only what the lists
 * bear out is said, so an old address can't claim something that isn't so.
 */
export function whatHappened(
  { did, list, key }: Record<string, string | string[] | undefined>,
  allergies: string[] | null,
  avoid: string[],
) {
  if (list !== "allergy" && list !== "avoid") return;
  if (did === "none") {
    return list === "allergy" && allergies?.length === 0
      ? "Saved: no allergies here."
      : undefined;
  }
  if (typeof key !== "string" || !key) return;
  const name = ruleName(key);
  const listed = (list === "allergy" ? allergies : avoid)?.includes(key);
  if (did === "added") return listed ? `Added ${name}.` : undefined;
  if (did !== "removed" || listed) return;
  if (list === "avoid" && allergies?.includes(key)) {
    return `${capital(name)} is on the allergy list now, so it stays there.`;
  }
  // A key that means nothing here isn't repeated back.
  const gone = name === key ? "Removed it." : `Removed ${name}.`;
  return list === "allergy" && allergies === null
    ? `${gone} Allergies are not set now.`
    : gone;
}
