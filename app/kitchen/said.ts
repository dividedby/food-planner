import { capital } from "@/lib/allergy/choices";
import type { ShelfItem } from "@/lib/db/kitchen";
import type { Place } from "@/lib/kitchen/items";
import { dayLabel } from "@/lib/kitchen/use-soon";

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
  if (did === "gone") return "Someone removed this, so nothing was saved.";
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
    case "stale":
      return `${name} changed since this page was opened, so nothing was saved. This is the latest.`;
  }
}
