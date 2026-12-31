import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./ChoiceTile.module.css";

export function ChoiceTile({
  stickerId,
  label,
  selected,
  onClick,
}: {
  stickerId: StickerId;
  label: string;
  selected: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.tile}
      aria-pressed={selected}
      onClick={onClick}
    >
      <MealSticker id={stickerId} size={38} />
      {label}
    </button>
  );
}
