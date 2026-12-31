import { Basket } from "./Basket";
import styles from "./BasketCount.module.css";

export function BasketCount({ count }: { count: number }) {
  return (
    <div
      className={styles.count}
      role="img"
      aria-label={`${count} in the basket`}
    >
      <Basket stickerId="chicken" size={38} />
      {count}
    </div>
  );
}
