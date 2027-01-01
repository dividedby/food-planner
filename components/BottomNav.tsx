import Link from "next/link";
import styles from "./BottomNav.module.css";

const TABS = [
  {
    id: "plan",
    label: "Plan",
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 2v5M16 2v5" />
      </>
    ),
  },
  {
    id: "recipes",
    label: "Recipes",
    icon: <path d="M5 3h14v18H5zM9 8h6M9 12h6" />,
  },
  {
    id: "kitchen",
    label: "Kitchen",
    icon: (
      <>
        <rect x="5" y="2" width="14" height="20" rx="2" />
        <path d="M5 10h14M9 5v2M9 13v4" />
      </>
    ),
  },
  {
    id: "list",
    label: "List",
    icon: (
      <path d="M9 6h12M9 12h12M9 18h12M3 6l1 1 2-2M3 12l1 1 2-2M3 18l1 1 2-2" />
    ),
  },
  {
    id: "stats",
    label: "Stats",
    icon: <path d="M4 21V11h4v10M10 21V4h4v17M16 21v-7h4v7" />,
  },
] as const;

export function BottomNav({
  current,
}: {
  current?: (typeof TABS)[number]["id"];
}) {
  return (
    <>
      {/* Keeps the end of the page clear of the fixed bar */}
      <div className={styles.space} />
      <nav className={styles.nav} aria-label="Main">
        {TABS.map((tab) => (
          <Link
            key={tab.id}
            href={`/${tab.id}`}
            className={styles.link}
            aria-current={tab.id === current ? "page" : undefined}
          >
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              {tab.icon}
            </svg>
            {tab.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
