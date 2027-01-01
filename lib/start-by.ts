// When to start a long recipe, counted back from dinner time on the clock face
// alone, so a day the clocks change makes no difference.

import { addDays, weekdayName } from "./week";

const DAY_MINUTES = 24 * 60;

/** A long recipe takes more than an hour, start to finish. */
export const isLong = (totalMinutes?: number): totalMinutes is number =>
  totalMinutes !== undefined && totalMinutes > 60;

// Minutes after midnight. Mornings say "am", and "pm" is said only when asked.
function clockWords(minutes: number, sayPm = false) {
  const hour = Math.floor(minutes / 60);
  const words = `${hour % 12 || 12}:${String(minutes % 60).padStart(2, "0")}`;
  if (hour < 12) return `${words} am`;
  return sayPm ? `${words} pm` : words;
}

const toMinutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** A stored "HH:MM" as it's said. */
export const timeWords = (time: string) => clockWords(toMinutes(time));

/** For a long recipe planned on `date`, with dinner at `dinnerTime` "HH:MM". */
export function startBy(
  date: string,
  dinnerTime: string,
  totalMinutes: number | undefined,
) {
  if (!isLong(totalMinutes)) return;
  const from = Math.floor((toMinutes(dinnerTime) - totalMinutes) / 5) * 5;
  // None, or how many days before as a negative.
  const days = Math.floor(from / DAY_MINUTES);
  const words = `Start by ${clockWords(from - days * DAY_MINUTES, days < 0)}`;
  return days ? `${words} ${weekdayName(addDays(date, days))}` : words;
}
