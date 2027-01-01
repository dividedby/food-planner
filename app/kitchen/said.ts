import { capital } from "@/lib/allergy/choices";
import type { FrozenItem, ShelfItem } from "@/lib/db/kitchen";
import { showAmount } from "@/lib/kitchen/freezer";
import type { Place } from "@/lib/kitchen/items";
import { dayLabel, shortDay } from "@/lib/kitchen/use-soon";

const GONE = "Someone removed this, so nothing was saved.";
/** For a form sent again after what it froze has gone. */
export const ALREADY_FROZEN =
  "This was already frozen earlier, so nothing was added.";
const staleWords = (name: string) =>
  `${name} changed since this page was opened, so nothing was saved. This is the latest.`;

export const frozeWords = ({ name, quantity, unit }: Omit<FrozenItem, "id">) =>
  `${capital(name)} is in the freezer, ${showAmount(quantity, unit)}.`;

/** As `whatHappened`, for frozen food. */
export function frozenHappened(
  did: string | string[] | undefined,
  item: FrozenItem | undefined,
  today: string,
) {
  if (did === "gone") return GONE;
  if (did === "already") return ALREADY_FROZEN;
  if (!item) {
    return did === "used" ? "Used up. It’s out of the freezer." : undefined;
  }
  const name = capital(item.name);
  switch (did) {
    case "froze":
      return frozeWords(item);
    case "saved": {
      const amount = showAmount(item.quantity, item.unit);
      return `Saved: ${name}, ${amount}, frozen ${shortDay(item.frozenOn, today)}.`;
    }
    case "stale":
      return staleWords(name);
  }
}

/**
 * The words for something done, from the address. The name comes from the row
 * and only what the row bears out is said. `item` is the one the address points
 * to, if it's still in this place.
 */
export function whatHappened(
  did: string | string[] | undefined,
  item: ShelfItem | undefined,
  place: Place,
  today: string,
) {
  if (did === "gone") return GONE;
  if (!item) {
    return did === "removed" ? `Removed it from the ${place}.` : undefined;
  }
  const name = capital(item.name);
  const day = item.useBy && dayLabel(item.useBy, today);
  switch (did) {
    case "have":
      if (item.level !== "have") return;
      return `${name} is in the ${place}${day ? `, ${day}` : ""}.`;
    case "low":
      return item.level === "low" ? `${name} is marked low.` : undefined;
    case "out":
      if (item.level !== "out") return;
      return `${name} is out. It’s under Run out.`;
    case "day":
      if (!item.useBySetByHand) return;
      return day ? `Saved: ${name}, ${day}.` : `Saved: no day for ${name}.`;
    case "badday":
      return "That isn’t a day. Pick one, then tap Save.";
    case "nofreeze":
      if (item.level !== "out") return;
      return `${name} is out, so there’s nothing to freeze.`;
    case "stale":
      return staleWords(name);
  }
}
