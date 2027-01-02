import { Basket } from "./Basket";
import styles from "./BasketCount.module.css";

/** A plain link, so the page it asks for is the one that's drawn. */
export function BasketCount({ count, href }: { count: number; href: string }) {
  return (
    <a
      className={styles.count}
      href={href}
      aria-label={`${count} in the basket`}
    >
      <Basket stickerId="chicken" size={38} />
      {count}
    </a>
  );
}
