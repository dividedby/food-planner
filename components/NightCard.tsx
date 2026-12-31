import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./NightCard.module.css";

export function NightCard({
  day,
  stickerId,
  name,
  onClick,
}: {
  day: string;
  stickerId: StickerId;
  name: string;
  onClick?: () => void;
}) {
  return (
    <button type="button" className={styles.night} onClick={onClick}>
      <span className={styles.day}>{day}</span>
      <span className={styles.meal}>
        <MealSticker id={stickerId} size="medium" />
        <b className={styles.name}>{name}</b>
      </span>
    </button>
  );
}
