import type { ReactNode } from "react";
import styles from "./TapeLabel.module.css";

export function TapeLabel({
  tone,
  children,
}: {
  tone: "lavender" | "pink" | "blue";
  children: ReactNode;
}) {
  return <span className={`${styles.tape} ${styles[tone]}`}>{children}</span>;
}
