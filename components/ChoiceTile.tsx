import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./ChoiceTile.module.css";

export function ChoiceTile({
  stickerId,
  label,
  selected,
  name,
  value,
  onClick,
}: {
  stickerId: StickerId;
  label: string;
  selected: boolean;
  /** With `value`, the tile submits its form, sending the two */
  name?: string;
  value?: string;
  onClick?: () => void;
}) {
  return (
    <button
      type={name ? "submit" : "button"}
      name={name}
      value={value}
      className={styles.tile}
      aria-pressed={selected}
      onClick={onClick}
    >
      <MealSticker id={stickerId} size={38} />
      {label}
    </button>
  );
}
