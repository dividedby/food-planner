import type { ReactNode } from "react";
import styles from "./KitchenInside.module.css";

export type KitchenPlace = "fridge" | "freezer" | "pantry";

/**
 * The lit inside of the fridge, freezer or pantry, holding KitchenShelves.
 * `open` adds the swung-back door at each side.
 */
export function KitchenInside({
  place,
  open,
  children,
}: {
  place: KitchenPlace;
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={`${styles.case} ${styles[place]} ${open ? styles.open : ""}`}
    >
      {open && <span className={styles.leftLeaf} aria-hidden="true" />}
      <div className={styles.inside}>
        {/* Stays light in dark mode, like a real fridge */}
        <div className={styles.content} data-theme="light">
          {children}
        </div>
      </div>
      {open && <span className={styles.rightLeaf} aria-hidden="true" />}
    </div>
  );
}
