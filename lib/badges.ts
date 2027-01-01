// The badges for a special night, and their words. Busy night is v1.1.

import type { StickerId } from "./stickers";

export const BADGES = {
  "date-night": "Date night",
  birthday: "Birthday",
  "game-day": "Game day",
  cookout: "Cookout",
  "guests-coming": "Guests coming",
  away: "Away",
  "sick-day": "Sick day",
  "from-the-freezer": "From the freezer",
} satisfies Partial<Record<StickerId, string>>;

export type Badge = keyof typeof BADGES;

export const isBadge = (value: string): value is Badge =>
  Object.hasOwn(BADGES, value);

/** A stored badge that isn't offered is named from its id. */
export function badgeName(id: string) {
  if (isBadge(id)) return BADGES[id];
  const words = id.replaceAll("-", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
