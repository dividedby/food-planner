import Link from "next/link";
import type { ComponentProps } from "react";
import type { Note } from "@/lib/allergy/words";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./DinnerPlate.module.css";

type Fields = Record<string, string>;

const Hidden = ({ fields }: { fields: Fields }) =>
  Object.entries(fields).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));

export function DinnerPlate({
  stickerId,
  day,
  name,
  href,
  locked,
  drop,
  note,
  foods,
  checkOff,
  addAll,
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
  /** What to buy or check. With `checkOff`, one with a `tap` is a button */
  foods: {
    stickerId: StickerId;
    name: string;
    amount: string;
    tap?: { label: string; fields: Fields };
  }[];
  /** Checks off what a tile, or "Add all", sends */
  checkOff?: ComponentProps<"form">["action"];
  /** "Add all", beside Drop */
  addAll?: boolean;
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
        {addAll && checkOff && foods.length > 0 && (
          <form
            key={JSON.stringify(foods.map((food) => food.tap?.fields))}
            action={checkOff}
            autoComplete="off"
          >
            {foods.map(
              (food, i) =>
                food.tap && <Hidden key={i} fields={food.tap.fields} />,
            )}
            <button
              type="submit"
              className={styles.addAll}
              aria-label={`Add all for ${name}`}
            >
              Add all
            </button>
          </form>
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
          {foods.map((food, i) => {
            const tile = (
              <>
                <MealSticker id={food.stickerId} size={34} />
                <b>{food.name}</b>
                <span className={styles.quiet}>{food.amount}</span>
              </>
            );
            return (
              <li key={i}>
                {checkOff && food.tap ? (
                  <form
                    key={JSON.stringify(food.tap.fields)}
                    action={checkOff}
                    autoComplete="off"
                  >
                    <Hidden fields={food.tap.fields} />
                    <button
                      type="submit"
                      className={`${styles.food} ${styles.tap}`}
                      aria-label={food.tap.label}
                    >
                      {tile}
                    </button>
                  </form>
                ) : (
                  <div className={styles.food}>{tile}</div>
                )}
              </li>
            );
          })}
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
