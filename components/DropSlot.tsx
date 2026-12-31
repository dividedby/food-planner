import styles from "./DropSlot.module.css";

export function DropSlot({ day }: { day: string }) {
  return <div className={styles.slot}>Drop on {day}</div>;
}
