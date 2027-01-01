import Link from "next/link";
import type { Note } from "@/lib/allergy/words";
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
}: {
  day: string;
  /** Left out for an open night, which reads quietly */
  stickerId?: StickerId;
  name: string;
  warning?: Note;
  tonight?: boolean;
  /** Without one it's a plain box */
  href?: string;
}) {
  const props = {
    className: `${styles.night} ${tonight ? styles.tonight : ""}`,
    "aria-current": tonight ? ("date" as const) : undefined,
  };
  const content = (
    <>
      <span className={styles.day}>
        {day}
        {tonight && <b className={styles.word}> Tonight</b>}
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
        </span>
      </span>
    </>
  );
  return href ? (
    <Link href={href} {...props}>
      {content}
    </Link>
  ) : (
    <div {...props}>{content}</div>
  );
}
