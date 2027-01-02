import { useId, type ReactNode } from "react";
import { ChoiceRadio } from "./ChoiceRadio";
import styles from "./LeftRow.module.css";

/** A food on "What’s left?": what and where it is, and what to say of it. */
export function LeftRow({
  picture,
  name,
  place,
  field,
  choices,
  picked,
  children,
}: {
  picture: ReactNode;
  name: string;
  /** Where it is, and for frozen food how much and since when */
  place: string;
  /** The radios' name */
  field: string;
  choices: { value: string; label: string }[];
  /** The value that starts checked */
  picked: string;
  /** Goes with the row in its form */
  children?: ReactNode;
}) {
  // A page has many, so each needs its own.
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id} className={styles.row}>
      <div id={id} className={styles.food}>
        <span className={styles.picture}>{picture}</span>
        <span className={styles.words}>
          <b>{name}</b>
          <small>{place}</small>
        </span>
      </div>
      <div className={styles.choices}>
        {choices.map(({ value, label }) => (
          <ChoiceRadio
            key={value}
            name={field}
            value={value}
            label={label}
            defaultChecked={value === picked}
          />
        ))}
      </div>
      {children}
    </div>
  );
}
