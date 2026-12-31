import Link from "next/link";
import styles from "./GearLink.module.css";

/** The settings gear in the top right corner of a page's header. */
export function GearLink({ href }: { href: string }) {
  return (
    <Link href={href} className={styles.gear} aria-label="Settings">
      <svg
        viewBox="0 0 24 24"
        width="22"
        height="22"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <circle cx="12" cy="12" r="3.5" />
        <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" />
      </svg>
    </Link>
  );
}
