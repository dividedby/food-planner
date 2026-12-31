import type { ReactNode } from "react";
import { FolderTabs, type FolderTab } from "./FolderTabs";
import styles from "./FolderCard.module.css";

export function FolderCard({
  tabs,
  current,
  label,
  children,
}: {
  tabs: FolderTab[];
  current: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.folder}>
      <FolderTabs tabs={tabs} current={current} label={label} />
      <div className={styles.card}>{children}</div>
    </div>
  );
}
