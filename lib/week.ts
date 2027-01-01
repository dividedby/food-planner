// The Week page's days and their words. Days are "YYYY-MM-DD", read as UTC
// midnight, so no clock change can shift one.

import { isDay } from "./kitchen/use-soon";

const DAY = 86_400_000;
const FIRST = "2000-01-01";
const LAST = "2100-12-31";

/** A day that can be shown or planned. */
export const isPlanDay = (text: string) =>
  isDay(text) && text >= FIRST && text <= LAST;

export function addDays(day: string, days: number) {
  return new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
}

export function mondayOf(day: string) {
  return addDays(day, -((new Date(day).getUTCDay() + 6) % 7));
}

/** Monday to Sunday. */
export const weekDays = (monday: string) =>
  Array.from({ length: 7 }, (_, n) => addDays(monday, n));

/** The days of this day's week and the next that can be planned. */
export function moveDays(day: string) {
  const monday = mondayOf(day);
  return [...weekDays(monday), ...weekDays(addDays(monday, 7))].filter(
    isPlanDay,
  );
}

/** Whether a night's plan can be changed or moved. */
export const canChange = (
  day: string,
  night: { locked: boolean; actualKind: string | null } | undefined,
  today: string,
) => isPlanDay(day) && day >= today && !night?.locked && !night?.actualKind;

/** The Monday of the week `?week=` asks for, or of this one. */
export function readWeek(value: string | string[] | undefined, today: string) {
  const day = Array.isArray(value) ? value[0] : value;
  return mondayOf(day && isPlanDay(day) ? day : today);
}

/** A day in the week before and after, left out where there are none. */
export function weeksBeside(monday: string) {
  const before = addDays(monday, -7);
  const after = addDays(monday, 7);
  return {
    ...(monday > FIRST && { before: before < FIRST ? FIRST : before }),
    ...(after <= LAST && { after }),
  };
}

export function weekTitle(monday: string, today: string) {
  const current = mondayOf(today);
  if (monday === current) return "This week";
  if (monday === addDays(current, 7)) return "Next week";
  if (monday === addDays(current, -7)) return "Last week";
  return "Week";
}

export const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" });
const SHORT = format({ month: "short", day: "numeric" });
const SHORT_AND_YEAR = format({
  month: "short",
  day: "numeric",
  year: "numeric",
});
const LONG = format({ weekday: "long", month: "long", day: "numeric" });
const LONG_AND_YEAR = format({
  weekday: "long",
  month: "long",
  day: "numeric",
  year: "numeric",
});
const WEEKDAY = format({ weekday: "short" });
const WEEKDAY_NAME = format({ weekday: "long" });

const yearOf = (day: string) => day.slice(0, 4);

/** "Jan 4 to 10", with the year when none of the week is in this one. */
export function rangeLabel(monday: string, today: string) {
  const sunday = addDays(monday, 6);
  const from = new Date(monday);
  const to = new Date(sunday);
  const sameMonth = from.getUTCMonth() === to.getUTCMonth();
  const words = `${SHORT.format(from)} to ${sameMonth ? to.getUTCDate() : SHORT.format(to)}`;
  if ([monday, sunday].some((day) => yearOf(day) === yearOf(today))) {
    return words;
  }
  return yearOf(monday) === yearOf(sunday)
    ? `${words}, ${yearOf(sunday)}`
    : `${SHORT_AND_YEAR.format(from)} to ${SHORT_AND_YEAR.format(to)}`;
}

/** "Mon 4" */
export function cardDay(day: string) {
  const date = new Date(day);
  return `${WEEKDAY.format(date)} ${date.getUTCDate()}`;
}

const TAPE = format({ weekday: "short", month: "short", day: "numeric" });
const TAPE_AND_YEAR = format({
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

/** "Wed, Jan 13", with the year when it isn't this one. */
export function tapeDay(day: string, today: string) {
  const sameYear = yearOf(day) === yearOf(today);
  return (sameYear ? TAPE : TAPE_AND_YEAR).format(new Date(day));
}

export const weekdayName = (day: string) => WEEKDAY_NAME.format(new Date(day));

/** "Thursday, January 7", with the year when it isn't this one. */
export function longDay(day: string, today: string) {
  const sameYear = yearOf(day) === yearOf(today);
  return (sameYear ? LONG : LONG_AND_YEAR).format(new Date(day));
}
