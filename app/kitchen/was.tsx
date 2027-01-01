import type { FrozenItem, ShelfItem } from "@/lib/db/kitchen";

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
