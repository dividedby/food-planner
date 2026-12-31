import { STICKERS, type StickerId } from "@/lib/stickers";
import styles from "./MealSticker.module.css";

const SIZES = { large: 60, medium: 36, small: 28 };

export function MealSticker({
  id,
  size,
  label,
}: {
  id: StickerId;
  size: keyof typeof SIZES | number;
  label?: string;
}) {
  const px = typeof size === "number" ? size : SIZES[size];
  return (
    <svg
      className={styles.sticker}
      width={px}
      height={px}
      viewBox="-8 -8 116 116"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {/* Without x and y the symbol lands 8 units low and right, and clips. */}
      <use
        href={`/stickers/${STICKERS[id]}.svg#${id}`}
        x="-8"
        y="-8"
        width="116"
        height="116"
      />
    </svg>
  );
}
