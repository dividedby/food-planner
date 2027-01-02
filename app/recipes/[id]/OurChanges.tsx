import type { ReactNode } from "react";
import { VERDICTS, type Verdict } from "@/lib/recipes/categories";
import type { describeChanges } from "@/lib/recipes/changes";
import { setChangeVerdict } from "../actions";
import styles from "../recipes.module.css";

/** Changes with Keep it and Not again, on a recipe and on a night. */
export function OurChanges({
  recipeId,
  made,
  changes,
  heading = "Our changes",
  children,
}: {
  recipeId: number;
  made: number;
  /** A `folded` one is in the Original since, so there's nothing to answer. */
  changes: (ReturnType<typeof describeChanges>[number] & {
    folded?: boolean;
  })[];
  heading?: string;
  /** Goes under the list */
  children?: ReactNode;
}) {
  return (
    <section className={styles.block}>
      <h2>{heading}</h2>
      <ul className={styles.changes}>
        {changes.map(({ id, words, note, verdict, idle, folded }) => (
          <li key={id}>
            <div id={`change-${id}`}>
              {words && <p>{words}</p>}
              {note && <p className={styles.note}>{note}</p>}
              {idle && <small>{idle}</small>}
            </div>
            {!folded && (
              <form action={setChangeVerdict.bind(null, recipeId, id)}>
                <input type="hidden" name="made" value={made} />
                <div
                  role="group"
                  aria-labelledby={`change-${id}`}
                  className={styles.verdicts}
                >
                  {(Object.keys(VERDICTS) as Verdict[]).map((value) => (
                    <button
                      key={value}
                      type="submit"
                      name="verdict"
                      value={value}
                      aria-pressed={verdict === value}
                    >
                      {VERDICTS[value]}
                    </button>
                  ))}
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      {children}
    </section>
  );
}
