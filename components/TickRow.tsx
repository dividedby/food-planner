import type { ReactNode } from "react";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import { StateChip } from "./StateChip";
import styles from "./TickRow.module.css";

/**
 * One food of a simple meal being planned: its sticker, its line with any notes
 * under it, and how the kitchen has it. With `tick` it's an extra, and the whole
 * row ticks it.
 */
export function TickRow({
  sticker,
  state,
  tick,
  children,
}: {
  sticker?: StickerId;
  state?: "buy" | "low" | "have";
  tick?: { name: string; value: string; checked?: boolean };
  children: ReactNode;
}) {
  const Row = tick ? "label" : "div";
  return (
    <li className={styles.item}>
      <Row className={`${styles.row} ${tick ? styles.ticked : ""}`}>
        {tick && (
          <input
            type="checkbox"
            name={tick.name}
            value={tick.value}
            defaultChecked={tick.checked}
            className={styles.box}
          />
        )}
        {sticker ? (
          <MealSticker id={sticker} size="small" />
        ) : (
          <span className={styles.noSticker} />
        )}
        <span className={styles.text}>{children}</span>
        {state && <StateChip state={state} />}
      </Row>
    </li>
  );
}
