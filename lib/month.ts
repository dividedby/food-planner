// The Month page's days and their words. A month is "YYYY-MM", and its days are
// read as UTC days, as lib/week.ts does.

import { addDays, format, isPlanDay, mondayOf, weekDays } from "./week";

const NAME = format({ month: "long" });
const LABEL = format({ month: "long", year: "numeric" });

export const monthOf = (day: string) => day.slice(0, 7);

const firstDay = (month: string) => `${month}-01`;

export const monthHref = (month: string) => `/plan/month?month=${month}`;

/** The month `?month=` asks for, or the one holding today. */
export function readMonth(value: string | string[] | undefined, today: string) {
  const month = Array.isArray(value) ? value[0] : value;
  return month && isPlanDay(firstDay(month)) ? month : monthOf(today);
}

/** Whole weeks, Monday first, with a gap for each day of another month. */
export function monthGrid(month: string) {
  const weeks: (string | undefined)[][] = [];
  let monday = mondayOf(firstDay(month));
  do {
    weeks.push(
      weekDays(monday).map((day) => (monthOf(day) === month ? day : undefined)),
    );
    monday = addDays(monday, 7);
  } while (monthOf(monday) === month);
  return weeks;
}

/** The month before and after, left out where there are none. */
export function monthsBeside(month: string) {
  const before = monthOf(addDays(firstDay(month), -1));
  // 31 days on from a 1st is always in the next month.
  const after = monthOf(addDays(firstDay(month), 31));
  return {
    ...(isPlanDay(firstDay(before)) && { before }),
    ...(isPlanDay(firstDay(after)) && { after }),
  };
}

/** "January" */
export const monthName = (month: string) =>
  NAME.format(new Date(firstDay(month)));

/** "January 2027" */
export const monthLabel = (month: string) =>
  LABEL.format(new Date(firstDay(month)));

/** Today's month when the week holds today, otherwise its Thursday's. */
export function monthOfWeek(monday: string, today: string) {
  if (mondayOf(today) === monday) return monthOf(today);
  const thursday = addDays(monday, 3);
  // The first week starts before the days that can be shown.
  return monthOf(isPlanDay(thursday) ? thursday : addDays(monday, 6));
}

/** This week from today's month, otherwise the week holding the month's 1st. */
export const weekHref = (month: string, today: string) =>
  month === monthOf(today) ? "/plan" : `/plan?week=${firstDay(month)}`;
