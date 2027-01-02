import { MOST } from "@/lib/recipes/size";
import styles from "./EatingPicker.module.css";

/**
 * "How many are eating?" for a simple meal, as buttons of the form around it, so
 * a tap keeps its ticks and it works before JavaScript loads. A button sends
 * `show`, and `eating` is what's picked now. Another number goes in `other`.
 */
export function EatingPicker({
  ask,
  picked,
}: {
  ask: string;
  picked?: number | "skip";
}) {
  // A number picked elsewhere gets a button of its own.
  const numbers = [
    ...new Set([2, 3, 4, ...(typeof picked === "number" ? [picked] : [])]),
  ].sort((a, b) => a - b);
  const choice = (value: number | "skip", label: string | number) => (
    <button
      key={value}
      type="submit"
      name="show"
      value={value}
      formNoValidate
      aria-pressed={picked === value}
      className={styles.choice}
    >
      {label}
    </button>
  );

  return (
    <fieldset className={styles.eating}>
      <legend>{ask}</legend>
      {/* What Enter does, which would otherwise tap the first number. */}
      <button
        type="submit"
        name="show"
        value="typed"
        tabIndex={-1}
        aria-hidden="true"
        className={styles.unseen}
      >
        Show
      </button>
      <input type="hidden" name="eating" value={picked ?? "none"} />
      <div className={styles.choices}>
        {numbers.map((number) => choice(number, number))}
        {choice("skip", "Skip")}
      </div>
      <div className={styles.another}>
        <label>
          Another number
          <input
            type="number"
            name="other"
            min={1}
            max={MOST}
            className={styles.input}
          />
        </label>
        <button type="submit" name="show" value="typed" className={styles.show}>
          Show
        </button>
      </div>
    </fieldset>
  );
}
