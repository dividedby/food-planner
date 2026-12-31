export type Frost = 0 | 1 | 2;

const DAY = 86_400_000;

/**
 * How much frost an IceCube has grown. Both dates are calendar dates,
 * "YYYY-MM-DD". Date.parse reads those as UTC midnight, so no time zone or
 * clock change can shift the count.
 */
export function frostLevel(frozenOn: string, today: string): Frost {
  const days = (Date.parse(today) - Date.parse(frozenOn)) / DAY;
  return days >= 30 ? 2 : days >= 14 ? 1 : 0;
}
