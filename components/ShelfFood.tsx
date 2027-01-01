import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./ShelfFood.module.css";

export function ShelfFood({
  picture,
  name,
  amount,
  low,
  day,
  href,
  onClick,
}: {
  /** A MealSticker of its packaging, a Basket, a Tub or an IceCube */
  picture: ReactNode;
  name: string;
  /** How much is frozen. It follows the name and is never cut off. */
  amount?: string;
  /** Shown instead of the day. No word means we have it. */
  low?: boolean;
  /** The use-by or frozen day, as shown */
  day?: ReactNode;
  /** Makes it a link to the food */
  href?: string;
  onClick?: () => void;
}) {
  const food = (
    <>
      <span className={styles.picture}>{picture}</span>
      {amount ? (
        <span className={styles.counted}>
          <span className={styles.name}>{name},</span>{" "}
          <span className={styles.amount}>{amount}</span>
        </span>
      ) : (
        <span className={styles.name}>{name}</span>
      )}
      {low ? (
        <span className={styles.low}>Low</span>
      ) : (
        // The blank line keeps pictures level along a shelf
        <span className={styles.day}>{day ?? "\u00a0"}</span>
      )}
    </>
  );
  return href ? (
    <Link href={href} className={styles.food}>
      {food}
    </Link>
  ) : (
    <button type="button" className={styles.food} onClick={onClick}>
      {food}
    </button>
  );
}
