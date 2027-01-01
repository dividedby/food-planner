import type { ShelfItem } from "@/lib/db/kitchen";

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
