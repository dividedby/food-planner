// What to eat first, and how its use-by day reads. Days are "YYYY-MM-DD", which
// Date.parse reads as UTC midnight, so no clock change can shift a count.

import type { Level, Place } from "./items";

const DAY = 86_400_000;
const SOON = 4;

const daysUntil = (day: string, today: string) =>
  (Date.parse(day) - Date.parse(today)) / DAY;

type Shelved = {
  place: Place | "freezer";
  name: string;
  level: Level | null;
  useBy: string | null;
};

/** Fridge and Pantry food that is due or past, soonest first. */
export function useSoon<T extends Shelved>(items: readonly T[], today: string) {
  return items
    .filter(
      (item): item is T & { useBy: string } =>
        item.place !== "freezer" &&
        item.level !== "out" &&
        item.useBy !== null &&
        daysUntil(item.useBy, today) <= SOON,
    )
    .sort(
      (a, b) => a.useBy.localeCompare(b.useBy) || a.name.localeCompare(b.name),
    );
}

const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
const WEEKDAY = format({ weekday: "short" });
const DATE = format({ month: "short", day: "numeric" });
const DATE_AND_YEAR = format({
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** A day on the calendar, written YYYY-MM-DD. */
export function isDay(text: string) {
  const time = Date.parse(text);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === text
  );
}

/** "Dec 6", with the year when it isn't this one. */
export function shortDay(day: string, today: string) {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return (sameYear ? DATE : DATE_AND_YEAR).format(new Date(day));
}

export function dayLabel(useBy: string, today: string) {
  const days = daysUntil(useBy, today);
  if (days === 0) return "by today";
  const date = new Date(useBy);
  if (days > 0 && days <= 6) return `by ${WEEKDAY.format(date)}`;
  return `${days < 0 ? "was" : "by"} ${shortDay(useBy, today)}`;
}
