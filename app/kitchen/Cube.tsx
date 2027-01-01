import { IceCube } from "@/components/IceCube";
import type { FrozenItem } from "@/lib/db/kitchen";
import { frostLevel } from "@/lib/frost";
import { cubeSticker } from "@/lib/kitchen/freezer";

/** A frozen food in its IceCube, frosted by how long it's been in. */
export function Cube({
  food: { name, frozenOn },
  today,
  size,
}: {
  food: FrozenItem;
  today: string;
  size: number;
}) {
  return (
    <IceCube
      stickerId={cubeSticker(name)}
      frost={frostLevel(frozenOn, today)}
      size={size}
    />
  );
}
