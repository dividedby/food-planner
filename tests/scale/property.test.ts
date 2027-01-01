import { describe, expect, it } from "vitest";
import { FOODS, parseIngredient, type ParsedLine } from "@/lib/ingredients";
import { scaleLine } from "@/lib/scale/line";

// What one of each unit comes to, in the base unit of its kind.
const SIZE: Record<string, [kind: string, size: number]> = {
  tsp: ["spoons", 1],
  tbsp: ["spoons", 3],
  cup: ["spoons", 48],
  quart: ["spoons", 192],
  oz: ["ounces", 1],
  lb: ["ounces", 16],
};

function total(parsed: ParsedLine, end: "min" | "max") {
  const parts = [parsed.quantity!, ...parsed.extra];
  return parts.reduce((sum, { amount, unit }) => {
    return sum + amount[end] * (SIZE[unit ?? ""]?.[1] ?? 1);
  }, 0);
}

/** The furthest the rounding rules let `got` be from `wanted`. */
function allowed(
  unit: string | null,
  wanted: number,
  got: number,
  range: boolean,
) {
  const kind = SIZE[unit ?? ""]?.[0];
  // Within 5% of one cup or spoon, or else to the nearest 1/8 tsp. The two
  // ends of a range share a unit, so they are only within a tenth.
  if (kind === "spoons") {
    return Math.max(wanted * (range ? 0.1 : 0.05), 1 / 8);
  }
  if (kind === "ounces") {
    // From 2 lb, pounds go to the nearest quarter or third: 2 oz at most.
    if (unit === "lb" && wanted >= 32) return 2;
    // Whole ounces from 8, else the nearest quarter or third.
    return wanted >= 8 ? 0.5 : 1 / 8;
  }
  if (unit === "g" || unit === "ml") {
    return wanted >= 100 ? 2.5 : wanted >= 10 ? 0.5 : 0.25;
  }
  if (unit === "kg") return 0.005;
  // Whole ones, and at least one.
  if (unit === "clove" || unit === "pinch") return got === 1 ? 1 : 0.5;
  return 1 / 8;
}

const AMOUNTS = ["1/4", "1/3", "1/2", "3/4", "1", "1 1/2", "2", "3", "5", "8"];
const FACTORS = [
  [1, 4],
  [1, 2],
  [2, 3],
  [3, 4],
  [5, 4],
  [3, 2],
  [2, 1],
  [3, 1],
  [7, 5],
  [6, 1],
];
// Metric amounts are bigger: a quarter of 1/4 g is nothing to weigh.
const METRIC = ["5", "15", "30", "75", "100", "125", "250", "400"];
const OUNCES = ["2", "3", "4", "6", "8", "12", "16", "24"];
const UNITS = ["tsp", "tbsp", "cup", "quart", "oz", "lb", "g", "ml", "kg"];

function check(line: string, to: number, from: number) {
  const result = scaleLine(line, to, from);
  const at = `${line} at ${to}/${from} -> ${result.text}`;
  if (result.status !== "scaled") {
    expect(result.text, at).toBe(line);
    return false;
  }
  const before = parseIngredient(line);
  const after = parseIngredient(result.text);
  expect(
    after.foods.map((food) => food.foodId),
    at,
  ).toEqual(before.foods.map((food) => food.foodId));

  expect(after.quantity, at).not.toBeNull();
  const unit = before.quantity!.unit;
  const pinch =
    after.quantity!.unit === "pinch" && SIZE[unit ?? ""]?.[0] === "spoons";
  for (const end of ["min", "max"] as const) {
    const wanted = (total(before, end) * to) / from;
    // A range that comes to one amount is written once.
    if (pinch) {
      expect(wanted, at).toBeLessThan(1 / 8);
      continue;
    }
    const got = total(after, end);
    const most = allowed(unit, wanted, got, line.includes(" to "));
    // Whatever the unit, no more than a quarter off. Cloves are at least 1.
    const limit = unit === "clove" ? most : Math.min(most, wanted / 4);
    expect(Math.abs(got - wanted), at).toBeLessThanOrEqual(limit + 1e-9);
  }
  return true;
}

describe("scaled amounts", () => {
  const names = FOODS.map((food) => food.name);

  it.each(UNITS)("stay right in %s, whatever the food", (unit) => {
    let scaled = 0;
    let tried = 0;
    names.forEach((name, index) => {
      for (const [n, [to, from]] of FACTORS.entries()) {
        // A quarter of 1/4 oz is nothing to weigh either.
        const amounts =
          unit === "g" || unit === "ml"
            ? METRIC
            : unit === "oz"
              ? OUNCES
              : AMOUNTS;
        const amount = amounts[(index + n) % amounts.length];
        const line = `${amount} ${unit} ${name}, divided`;
        tried += 1;
        if (check(line, to, from)) scaled += 1;
      }
    });

    expect(scaled / tried).toBeGreaterThan(0.95);
  });

  // One test for each unit or factor, so none nears the time limit in CI.
  it.each(UNITS)("stay right in %s for every factor from 1 to 12", (unit) => {
    for (const amount of [...AMOUNTS, "1/8", "2/3", "2 1/3", "250"]) {
      for (let to = 1; to <= 12; to += 1) {
        for (let from = 1; from <= 12; from += 1) {
          if (to !== from) check(`${amount} ${unit} flour`, to, from);
        }
      }
    }
  });

  it.each(FACTORS)(
    "stay right for counted food, ranges and sums at %i/%i",
    (to, from) => {
      for (const food of FOODS) {
        check(`3 ${food.plural ?? food.name}`, to, from);
        check(`1 ${food.name}, chopped`, to, from);
        check(`2 to 3 tbsp ${food.name}`, to, from);
        check(`1 cup plus 2 tbsp ${food.name}`, to, from);
        check(`4 cloves ${food.name}`, to, from);
      }
    },
  );
});
