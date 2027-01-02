import Link from "next/link";
import type { ComponentProps } from "react";
import type { Note } from "@/lib/allergy/words";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./DinnerPlate.module.css";

export function DinnerPlate({
  stickerId,
  day,
  name,
  href,
  locked,
  drop,
  note,
  foods,
  totals = [],
  freezer = [],
  optional = [],
  have = [],
  warning,
}: {
  /** Left out, with the day, for the Extras */
  stickerId?: StickerId;
  day?: string;
  name: string;
  /** The dinner's night */
  href?: string;
  /** A locked night says so, and has no Drop */
  locked?: boolean;
  /** "Drop", sending the night's plan as the page shows it */
  drop?: { action: ComponentProps<"form">["action"]; was: string };
  /** Said when there's nothing to list what to buy from */
  note?: string;
  /** What to buy or check */
  foods: { stickerId: StickerId; name: string; amount: string }[];
  /** "Limes: 4 in all, for fajitas and soup." */
  totals?: string[];
  /** What's frozen that couldn't be counted off */
  freezer?: string[];
  optional?: string[];
  have?: string[];
  /** The dinner's allergy or avoid warning */
  warning?: Note;
}) {
  return (
    <div className={styles.plate}>
      <div className={styles.head}>
        {stickerId && <MealSticker id={stickerId} size={38} />}
        <div className={styles.dinner}>
          {day && <span className={styles.quiet}>{day}</span>}
          <h2 className={styles.name}>
            {href ? <Link href={href}>{name}</Link> : name}
          </h2>
        </div>
        {locked ? (
          <span className={styles.quiet}>Locked</span>
        ) : (
          drop && (
            // Made anew when the plan changes, and never refilled on Back.
            <form key={drop.was} action={drop.action} autoComplete="off">
              <input type="hidden" name="was" value={drop.was} />
              <button
                type="submit"
                className={styles.drop}
                aria-label={`Drop ${name}`}
              >
                Drop
              </button>
            </form>
          )
        )}
      </div>
      {warning && (
        <p
          className={`${styles.warning} ${warning.allergy ? styles.allergy : ""}`}
        >
          {warning.text}
        </p>
      )}
      {note && <p className={styles.said}>{note}</p>}
      {foods.length > 0 && (
        <ul className={styles.foods}>
          {foods.map((food, i) => (
            <li key={i}>
              <div className={styles.food}>
                <MealSticker id={food.stickerId} size={34} />
                <b>{food.name}</b>
                <span className={styles.quiet}>{food.amount}</span>
              </div>
            </li>
          ))}
        </ul>
      )}
      {[...new Set([...totals, ...freezer])].map((words) => (
        <p key={words} className={styles.said}>
          {words}
        </p>
      ))}
      {optional.length > 0 && (
        <p className={styles.quiet}>Optional: {optional.join(", ")}.</p>
      )}
      {have.length > 0 && (
        <p className={styles.quiet}>Already have: {have.join(", ")}</p>
      )}
    </div>
  );
}
