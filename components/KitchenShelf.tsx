import type { ReactNode } from "react";
import styles from "./KitchenShelf.module.css";

/** One shelf inside a KitchenInside: its foods side by side on a plank. */
export function KitchenShelf({
  heading,
  children,
}: {
  heading?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.shelf}>
      {heading && <h3 className={styles.heading}>{heading}</h3>}
      <div className={styles.foods}>{children}</div>
      <div className={styles.plank} />
    </div>
  );
}
