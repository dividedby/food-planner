import Link from "next/link";
import styles from "./FolderTabs.module.css";

export type FolderTab = { label: string; href: string };

export function FolderTabs({
  tabs,
  current,
  label,
}: {
  tabs: FolderTab[];
  /** The href of the tab being shown */
  current: string;
  /** Names the nav */
  label: string;
}) {
  return (
    <nav className={styles.tabs} aria-label={label}>
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          className={styles.tab}
          aria-current={tab.href === current ? "page" : undefined}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
