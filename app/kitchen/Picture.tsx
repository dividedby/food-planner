import { Basket } from "@/components/Basket";
import { MealSticker } from "@/components/MealSticker";
import { Tub } from "@/components/Tub";
import type { Place } from "@/lib/kitchen/items";
import { shelfPicture } from "@/lib/kitchen/shelf-picture";

/** A food as it's drawn in this place. `size` is the sticker's. */
export function Picture({
  name,
  place,
  size,
}: {
  name: string;
  place: Place;
  size: number;
}) {
  const { kind, sticker } = shelfPicture(name, place);
  if (kind === "basket") return <Basket stickerId={sticker} size={size + 3} />;
  if (kind === "tub") return <Tub stickerId={sticker} size={size + 1} />;
  return <MealSticker id={sticker} size={size} />;
}
