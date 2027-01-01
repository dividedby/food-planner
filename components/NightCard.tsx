import Link from "next/link";
import type { Note } from "@/lib/allergy/words";
import { badgeName } from "@/lib/badges";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./NightCard.module.css";

export function NightCard({
  day,
  stickerId,
  name,
  warning,
  tonight,
  href,
  locked,
  badge,
  startBy,
  grip,
  lifted,
}: {
  day: string;
  /** Left out for an open night, which reads quietly */
  stickerId?: StickerId;
  name: string;
  warning?: Note;
  tonight?: boolean;
  /** Without one it's a plain box */
  href?: string;
  locked?: boolean;
  /** A special night's sticker */
  badge?: StickerId;
  /** "Start by 3:00", for a long recipe */
  startBy?: string;
  /** Shows the dots that pick it up by touch */
  grip?: boolean;
  /** Picked up, and following the pointer */
  lifted?: boolean;
}) {
  const props = {
    className: [
      styles.night,
      tonight && styles.tonight,
      grip && styles.movable,
      lifted && styles.lifted,
    ]
      .filter(Boolean)
      .join(" "),
    "aria-current": tonight ? ("date" as const) : undefined,
  };
  const content = (
    <>
      <span className={styles.day}>
        {day}
        {tonight && <b className={styles.word}> Tonight</b>}
        {locked && <Padlock />}
        {badge && (
          <MealSticker id={badge} size="small" label={badgeName(badge)} />
        )}
      </span>
      <span className={styles.meal}>
        {stickerId && <MealSticker id={stickerId} size="medium" />}
        <span className={styles.what}>
          {stickerId ? (
            <b className={styles.name}>{name}</b>
          ) : (
            <span className={`${styles.name} ${styles.open}`}>{name}</span>
          )}
          {warning && (
            <span
              className={`${styles.warning} ${warning.allergy ? styles.allergy : ""}`}
            >
              {warning.text}
            </span>
          )}
          {startBy && <span className={styles.startBy}>{startBy}</span>}
        </span>
      </span>
      {/* For pointers only. "Move to" is the way by keyboard. */}
      {grip && (
        <span className={styles.grip} data-grip="" aria-hidden="true">
          <span className={styles.dots} />
        </span>
      )}
    </>
  );
  return href ? (
    // The browser's own link drag would take over from ours.
    <Link href={href} draggable={false} {...props}>
      {content}
    </Link>
  ) : (
    <div {...props}>{content}</div>
  );
}

function Padlock() {
  return (
    <svg
      width="12"
      height="14"
      viewBox="0 0 12 14"
      role="img"
      aria-label="Locked"
    >
      <path
        d="M3 7V4a3 3 0 0 1 6 0v3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <rect x="1" y="6" width="10" height="7" rx="2" fill="currentColor" />
    </svg>
  );
}
