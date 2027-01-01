import { VERDICTS, type Verdict } from "@/lib/recipes/categories";
import type { describeChanges } from "@/lib/recipes/changes";
import { setChangeVerdict } from "../actions";
import styles from "../recipes.module.css";

export function OurChanges({
  recipeId,
  made,
  changes,
}: {
  recipeId: number;
  made: number;
  changes: ReturnType<typeof describeChanges>;
}) {
  return (
    <section className={styles.block}>
      <h2>Our changes</h2>
      <ul className={styles.changes}>
        {changes.map(({ id, words, note, verdict, stale }) => (
          <li key={id}>
            <div id={`change-${id}`}>
              {words && <p>{words}</p>}
              {note && <p className={styles.note}>{note}</p>}
              {stale && (
                <small>This change no longer fits: its line is gone.</small>
              )}
            </div>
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
          </li>
        ))}
      </ul>
    </section>
  );
}
