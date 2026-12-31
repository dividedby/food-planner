import type { ReactNode } from "react";
import styles from "./StickyNote.module.css";

export function StickyNote({ children }: { children: ReactNode }) {
  return <div className={styles.note}>{children}</div>;
}
