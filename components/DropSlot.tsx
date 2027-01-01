import { slotWords } from "@/lib/drag";
import styles from "./DropSlot.module.css";

/** `swap` is for a night that has a plan to change places with. */
export function DropSlot({
  day,
  swap = false,
}: {
  day: string;
  swap?: boolean;
}) {
  return <div className={styles.slot}>{slotWords(day, swap)}</div>;
}
