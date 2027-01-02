// Exact amounts for a scaled line: how big they come out, in which unit, and
// how the number is written.

import type { Unit } from "@/lib/ingredients";

/** A fraction in lowest terms, so nothing drifts before it is rounded. */
export type Rat = { n: number; d: number };

export function rat(n: number, d = 1): Rat {
  let [a, b] = [n, d];
  while (b) [a, b] = [b, a % b];
  return { n: n / (a || 1), d: d / (a || 1) };
}

export const add = (a: Rat, b: Rat) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const times = (a: Rat, b: Rat) => rat(a.n * b.n, a.d * b.d);
export const num = (a: Rat) => a.n / a.d;
export const same = (a: Rat, b: Rat) => a.n === b.n && a.d === b.d;

const whole = (a: Rat) => Math.floor(a.n / a.d);
const part = (a: Rat) => rat(a.n % a.d, a.d);

/** "3", "1/2" or "1 1/2". */
export function writeFraction(a: Rat) {
  const rest = part(a);
  if (!rest.n) return String(whole(a));
  const fraction = `${rest.n}/${rest.d}`;
  return whole(a) ? `${whole(a)} ${fraction}` : fraction;
}

const fractions = (...list: string[]) =>
  list.map((text) => {
    const [n, d] = text.split("/").map(Number);
    return rat(n, d ?? 1);
  });
const QUARTERS = fractions("0", "1/4", "1/2", "3/4");
const COUNTS = fractions("0", "1/4", "1/3", "1/2", "2/3", "3/4");
const SPOONS = {
  tsp: fractions("0", "1/8", "1/4", "1/2", "3/4"),
  tbsp: fractions("0", "1/2"),
  cup: COUNTS,
};
type Spoon = keyof typeof SPOONS;

const fits = (value: Rat, allowed: Rat[]) =>
  value.n > 0 && allowed.some((step) => same(step, part(value)));

/** The closest whole number plus one of the allowed fractions. Ties go up. */
function nearest(value: Rat, allowed: Rat[]) {
  const base = rat(whole(value));
  let best = base;
  for (const step of [...allowed, rat(1)]) {
    const next = add(base, step);
    if (Math.abs(num(next) - num(value)) <= Math.abs(num(best) - num(value))) {
      best = next;
    }
  }
  return best;
}

/** Rounding may move an amount by a quarter of it, and no more. */
const near = (written: Rat, wanted: Rat) =>
  Math.abs(num(written) - num(wanted)) <= num(wanted) / 4;

// US volume is worked in teaspoons.
export const TSP: Partial<Record<Unit, number>> = {
  tsp: 1,
  tbsp: 3,
  cup: 48,
  pint: 96,
  quart: 192,
  gallon: 768,
};
const inSpoon = (tsp: Rat, unit: Spoon) => times(tsp, rat(1, TSP[unit]));
const toTsp = (value: Rat, unit: Spoon) => times(value, rat(TSP[unit]!));

/** One amount in one unit. `min` equals `max` unless it's a range. */
export type Term = { min: Rat; max: Rat; unit: Unit | null };
export type Measured = {
  /** Two terms are "X plus Y". */
  terms: Term[];
  approx: boolean;
  pinch?: boolean;
};

const term = (value: Rat, unit: Unit | null): Term => ({
  min: value,
  max: value,
  unit,
});
const spoonTerm = (tsp: Rat, unit: Spoon) => term(inSpoon(tsp, unit), unit);

/** Whether a cook would measure this many teaspoons with one cup or spoon. */
function single(tsp: Rat): Term | null {
  const value = num(tsp);
  const unit: Spoon | null =
    value >= 12 && fits(inSpoon(tsp, "cup"), SPOONS.cup)
      ? "cup"
      : value >= 3 && value < 24 && fits(inSpoon(tsp, "tbsp"), SPOONS.tbsp)
        ? "tbsp"
        : value < 3 && fits(tsp, SPOONS.tsp)
          ? "tsp"
          : null;
  return unit && spoonTerm(tsp, unit);
}

/** "X plus Y", with the biggest X that leaves a measurable Y. */
function pair(tsp: Rat): Term[] | null {
  const value = num(tsp);
  const firsts: [Rat, Spoon][] = [];
  if (value >= 12) {
    const cups = whole(inSpoon(tsp, "cup"));
    for (let n = cups; n >= Math.max(0, cups - 1); n -= 1) {
      for (const step of [...SPOONS.cup].reverse()) {
        firsts.push([toTsp(add(rat(n), step), "cup"), "cup"]);
      }
    }
  }
  if (value >= 3 && value < 24) {
    firsts.push([rat(Math.floor(value / 3) * 3), "tbsp"]);
  }
  if (value < 3) firsts.push([add(tsp, rat(-1, 8)), "tsp"]);

  for (const [first, unit] of firsts) {
    const rest = add(tsp, rat(-first.n, first.d));
    if (num(first) <= 0 || num(rest) <= 0) continue;
    if (unit === "cup" && num(first) < 12) continue;
    if (unit === "tsp") {
      if (!fits(first, SPOONS.tsp)) continue;
      return [spoonTerm(first, "tsp"), spoonTerm(rest, "tsp")];
    }
    const second = single(rest);
    // The smaller unit second: never "cup plus cup".
    if (second && second.unit !== "cup" && second.unit !== unit) {
      return [spoonTerm(first, unit), second];
    }
  }
  return null;
}

const exactly = (tsp: Rat) => {
  const one = single(tsp);
  return one ? [one] : pair(tsp);
};

/** The closest single measure, if it is within 5%: better than "X plus Y". */
function almost(tsp: Rat): Term | null {
  const value = num(tsp);
  let best: Term | null = null;
  let off = value * 0.05;
  for (const unit of ["cup", "tbsp", "tsp"] as const) {
    const base = rat(whole(inSpoon(tsp, unit)));
    for (const step of [...SPOONS[unit], rat(1)]) {
      const candidate = toTsp(add(base, step), unit);
      const found = candidate.n > 0 ? single(candidate) : null;
      if (found && Math.abs(num(candidate) - value) <= off) {
        best = found;
        off = Math.abs(num(candidate) - value);
      }
    }
  }
  return best;
}

function volume(tsp: Rat): Measured | null {
  if (num(tsp) < 1 / 8)
    return { terms: [term(tsp, null)], approx: false, pinch: true };
  const exact = exactly(tsp);
  if (exact) return { terms: exact, approx: false };
  const close = almost(tsp);
  if (close) return { terms: [close], approx: true };
  // The nearest eighth of a teaspoon that can be written.
  const eighths = Math.round(num(tsp) * 8);
  const miss = (n: number) => Math.abs(n / 8 - num(tsp));
  for (let off = 0; off < 100; off += 1) {
    for (const n of [eighths - off, eighths + off].sort(
      (a, b) => miss(a) - miss(b),
    )) {
      const terms = n > 0 ? exactly(rat(n, 8)) : null;
      if (!terms) continue;
      const written = inTeaspoons(
        terms.map((t) => ({ value: t.min, unit: t.unit! })),
      )!;
      return near(written, tsp) ? { terms, approx: true } : null;
    }
  }
  return null;
}

/** A range has one unit for both ends. */
function volumeRange(low: Rat, high: Rat): Measured | null {
  if (num(low) < 1 / 8) {
    return num(high) < 1 / 8 ? volume(high) : null;
  }
  const ranged = (unit: Spoon, min: Rat, max: Rat, approx: boolean) => ({
    terms: [{ min, max, unit }],
    approx,
  });
  for (const unit of ["cup", "tbsp", "tsp"] as const) {
    const [min, max] = [inSpoon(low, unit), inSpoon(high, unit)];
    const inReach =
      unit === "cup"
        ? num(low) >= 12
        : unit === "tbsp"
          ? num(low) >= 3
          : num(high) <= 12;
    if (inReach && fits(min, SPOONS[unit]) && fits(max, SPOONS[unit])) {
      return ranged(unit, min, max, false);
    }
  }
  const unit = num(low) >= 12 ? "cup" : num(high) <= 12 ? "tsp" : "tbsp";
  const ends = [low, high].map((end) => inSpoon(end, unit));
  const [min, max] = ends.map((end) => nearest(end, SPOONS[unit]));
  const close = near(min, ends[0]) && near(max, ends[1]);
  return close ? ranged(unit, min, max, true) : null;
}

const WHOLE = new Set<Unit>(["clove", "sprig", "pinch", "dash"]);

function roundMetric(value: Rat, unit: Unit): Rat {
  const size = num(value);
  const step =
    unit === "kg" || unit === "l"
      ? rat(1, 100)
      : size >= 100
        ? rat(5)
        : size >= 10
          ? rat(1)
          : rat(1, 2);
  const steps = times(value, rat(step.d, step.n));
  return times(rat(Math.floor((2 * steps.n + steps.d) / (2 * steps.d))), step);
}

export const isMetric = (unit: Unit | null) =>
  unit === "g" || unit === "ml" || unit === "kg" || unit === "l";

function rounded(value: Rat, unit: Unit | null): Rat {
  if (unit && WHOLE.has(unit)) {
    return rat(Math.max(1, Math.floor(num(value) + 0.5)));
  }
  // From 8 oz up, a scale is read in whole ounces.
  if (unit === "oz" && num(value) >= 8) {
    return rat(Math.floor(num(value) + 0.5));
  }
  return isMetric(unit) ? roundMetric(value, unit!) : nearest(value, COUNTS);
}

/**
 * The amount from `min` to `max` of `unit`, as it should be written. With
 * `keep`, the unit can't change, as in "2 heaping tbsp". Null if it can't be
 * written.
 */
export function measure(
  min: Rat,
  max: Rat,
  unit: Unit | null,
  keep = false,
): Measured | null {
  const exact = (inUnit: Unit | null): Measured => ({
    terms: [{ min, max, unit: inUnit }],
    approx: false,
  });
  if (unit && unit in TSP) {
    const spoon = unit in SPOONS;
    if (keep) {
      const allowed = spoon ? SPOONS[unit as Spoon] : QUARTERS;
      return fits(min, allowed) && fits(max, allowed) ? exact(unit) : null;
    }
    // Pints, quarts and gallons stay while they are 1 or more.
    if (!spoon && num(min) >= 1 && fits(min, QUARTERS) && fits(max, QUARTERS)) {
      return exact(unit);
    }
    const [low, high] = [min, max].map((end) => times(end, rat(TSP[unit]!)));
    return same(low, high) ? volume(low) : volumeRange(low, high);
  }
  // Under 2 lb, what isn't a quarter or third of a pound is weighed in ounces.
  if (
    unit === "lb" &&
    num(min) < 2 &&
    !(num(min) >= 1 / 4 && fits(min, COUNTS) && fits(max, COUNTS))
  ) {
    return keep
      ? null
      : measure(times(min, rat(16)), times(max, rat(16)), "oz");
  }
  const low = rounded(min, unit);
  const high = rounded(max, unit);
  // Whole cloves and pinches are at least 1, and aren't called "about".
  const counted = !!unit && WHOLE.has(unit);
  if (!counted && !(near(low, min) && near(high, max))) return null;
  const approx = !counted && !(same(low, min) && same(high, max));
  return { terms: [{ min: low, max: high, unit }], approx };
}

/** "1/2 cup plus 2 tbsp" in teaspoons. Null unless it's all cups and spoons. */
export function inTeaspoons(parts: { value: Rat; unit: Unit }[]) {
  if (!parts.every(({ unit }) => unit in SPOONS)) return null;
  return parts.reduce(
    (sum, { value, unit }) => add(sum, toTsp(value, unit as Spoon)),
    rat(0),
  );
}
