import Link from "next/link";
import { RATINGS, type Rating } from "@/lib/rating";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./DayTile.module.css";

export function DayTile({
  day,
  stickerId,
  rating,
  today,
  badge,
  href,
  label,
}: {
  day: number;
  stickerId?: StickerId;
  rating?: Rating;
  today?: boolean;
  badge?: StickerId;
  /** Without one it's a plain box */
  href?: string;
  label: string;
}) {
  const props = {
    className: `${styles.tile} ${rating ? styles[rating] : ""} ${today ? styles.today : ""}`,
    "aria-label": rating ? `${label}, ${RATINGS[rating].word}` : label,
    "aria-current": today ? ("date" as const) : undefined,
  };
  const content = (
    <>
      <span className={styles.day}>{day}</span>
      {stickerId && <MealSticker id={stickerId} size={34} />}
      {badge && (
        <span className={styles.badge}>
          <MealSticker id={badge} size={18} />
        </span>
      )}
      {(rating === "loved" || rating === "not-again") && (
        <svg className={styles.mark} viewBox="0 0 20 20" aria-hidden="true">
          {rating === "loved" ? (
            <path
              d="M10 18C2 12 0 8 2 4.5 4 1 8.5 2 10 5c1.5-3 6-4 8-.5C20 8 18 12 10 18z"
              fill="#fff"
            />
          ) : (
            <path
              d="M5 5l10 10M15 5L5 15"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
            />
          )}
        </svg>
      )}
    </>
  );
  return href ? (
    <Link href={href} {...props}>
      {content}
    </Link>
  ) : (
    // A plain box can't be named, so it's read as one picture.
    <div role="img" {...props}>
      {content}
    </div>
  );
}
