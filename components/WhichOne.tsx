import styles from "./WhichOne.module.css";

/**
 * A question about one ingredient line, closed until tapped, with a button for
 * each answer. Plain markup and a form, so it works before JavaScript loads.
 */
export function WhichOne({
  ask,
  choices,
  action,
  fields,
}: {
  /** "Which pepper?" */
  ask: string;
  choices: readonly { id: string; label: string }[];
  /** Gets `fields` and the picked id as `choice` */
  action?: (data: FormData) => void | Promise<void>;
  fields?: Record<string, string | number>;
}) {
  return (
    <details>
      <summary className={styles.ask}>{ask}</summary>
      <form action={action}>
        {Object.entries(fields ?? {}).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <div role="group" aria-label={ask} className={styles.choices}>
          {choices.map(({ id, label }) => (
            <button key={id} type="submit" name="choice" value={id}>
              {label}
            </button>
          ))}
        </div>
      </form>
    </details>
  );
}
