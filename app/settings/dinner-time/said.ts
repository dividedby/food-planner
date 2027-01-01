import { timeWords } from "@/lib/start-by";

/**
 * The words for a save, from the address. The time comes from what's stored, so
 * nothing in the address is repeated back.
 */
export function whatHappened(
  saved: string | string[] | undefined,
  stored: string | null,
) {
  if (saved === "no") return "That isn’t a time, so nothing was saved.";
  if (saved !== "yes") return;
  return stored
    ? `Saved. Dinner is at ${timeWords(stored)}.`
    : "Saved. There’s no set dinner time.";
}
