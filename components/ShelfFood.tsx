import type { ReactNode } from "react";
import styles from "./ShelfFood.module.css";

export function ShelfFood({
  picture,
  name,
  low,
  day,
  onClick,
}: {
  /** A MealSticker of its packaging, a Basket, a Tub or an IceCube */
  picture: ReactNode;
  name: string;
  /** Shown instead of the day. No word means we have it. */
  low?: boolean;
  /** The use-by or frozen day, as shown */
  day?: string;
  onClick?: () => void;
}) {
  return (
    <button type="button" className={styles.food} onClick={onClick}>
      {picture}
      <span>{name}</span>
      {low ? (
        <span className={styles.low}>Low</span>
      ) : (
        // The blank line keeps pictures level along a shelf
        <span className={styles.day}>{day ?? "\u00a0"}</span>
      )}
    </button>
  );
}
