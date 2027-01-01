import { Children, type ReactNode } from "react";
import styles from "./KitchenShelf.module.css";

/** One shelf inside a KitchenInside: its foods side by side on a plank. */
export function KitchenShelf({
  heading,
  wrap,
  children,
}: {
  heading?: string;
  /** As many shelves as the foods need, three or four across */
  wrap?: boolean;
  children: ReactNode;
}) {
  if (wrap) {
    const shelves = (
      <div className={styles.wrapping}>
        {Children.map(children, (child) => (
          <div className={styles.spot}>{child}</div>
        ))}
      </div>
    );
    if (!heading) return shelves;
    // A group of a whole page, right under its title
    return (
      <section className={styles.group}>
        <h2 className={styles.heading}>{heading}</h2>
        {shelves}
      </section>
    );
  }
  return (
    <div className={styles.shelf}>
      {heading && <h3 className={styles.heading}>{heading}</h3>}
      <div className={styles.foods}>{children}</div>
      <div className={styles.plank} />
    </div>
  );
}
