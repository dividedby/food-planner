import type { FrozenItem, ShelfItem, Was, WasFrozen } from "@/lib/db/kitchen";
import { isPlace, LEVELS } from "@/lib/kitchen/items";

/** What the form showed, so a save from an out-of-date page is refused. */
export function wasField({
  place,
  name,
  level,
  useBy,
  useBySetByHand,
}: ShelfItem) {
  const was = { place, name, level, useBy, useBySetByHand };
  return <input type="hidden" name="was" value={JSON.stringify(was)} />;
}

export function frozenWasField({ name, quantity, unit, frozenOn }: FrozenItem) {
  const was = { name, quantity, unit, frozenOn };
  return <input type="hidden" name="was" value={JSON.stringify(was)} />;
}

/** What a shelf food's form showed, if it came back in one piece. */
export function readWas(sent: unknown): Was | undefined {
  try {
    const was = JSON.parse(String(sent));
    const level = LEVELS.find((one) => one === was.level);
    const { place, name, useBy, useBySetByHand } = was;
    if (
      isPlace(place) &&
      level &&
      typeof name === "string" &&
      (useBy === null || typeof useBy === "string") &&
      typeof useBySetByHand === "boolean"
    ) {
      return { place, name, level, useBy, useBySetByHand };
    }
  } catch {
    // Not what any of our forms send.
  }
}

/** What a frozen food's form showed, if it came back in one piece. */
export function readWasFrozen(sent: unknown): WasFrozen | undefined {
  try {
    const { name, quantity, unit, frozenOn } = JSON.parse(String(sent));
    if (
      typeof name === "string" &&
      typeof quantity === "number" &&
      (unit === null || typeof unit === "string") &&
      typeof frozenOn === "string"
    ) {
      return { name, quantity, unit, frozenOn };
    }
  } catch {
    // Not what any of our forms send.
  }
}
