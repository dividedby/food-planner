import type { StickerId } from "@/lib/stickers";

// Each holiday is named for its sticker.
export type Holiday = Extract<
  StickerId,
  "easter" | "fourth-of-july" | "halloween" | "thanksgiving" | "holidays"
>;

const DAY = 86_400_000;

/** The holiday the farm is dressed for on a calendar date, "YYYY-MM-DD". */
export function holidayOn(date: string): Holiday | null {
  // UTC throughout, so the date is read as written in any time zone.
  const time = Date.parse(date);
  const today = new Date(time);
  const year = today.getUTCFullYear();

  // The 7 days up to and including a day of this year.
  const weekTo = (month: number, day: number) => {
    const last = Date.UTC(year, month - 1, day);
    return time <= last && time > last - 7 * DAY;
  };

  if (weekTo(...easter(year))) return "easter";
  if (weekTo(7, 4)) return "fourth-of-july";
  if (weekTo(10, 31)) return "halloween";
  if (weekTo(11, thanksgiving(year))) return "thanksgiving";
  if (today.getUTCMonth() === 11 && today.getUTCDate() >= 11) return "holidays";
  return null;
}

// The fourth Thursday of November.
function thanksgiving(year: number) {
  const first = new Date(Date.UTC(year, 10, 1)).getUTCDay();
  return 22 + ((4 - first + 7) % 7);
}

// The anonymous Gregorian computus. Returns [month, day].
function easter(year: number): [number, number] {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return [Math.floor(n / 31), (n % 31) + 1];
}
