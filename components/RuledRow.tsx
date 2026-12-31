import type { ReactNode } from "react";
import styles from "./RuledRow.module.css";

export function RuledRow({ children }: { children: ReactNode }) {
  return <div className={styles.row}>{children}</div>;
}
