import { useId, type ComponentProps } from "react";
import { ChoiceTile } from "./ChoiceTile";
import styles from "./HowDidItGo.module.css";

/** "How did tonight go?": what happened, in one tap. */
export function HowDidItGo({
  heading,
  action,
  was,
  made,
  elseHref,
}: {
  heading: string;
  action: ComponentProps<"form">["action"];
  /** The night's plan as the page shows it, as `planWas` gives it */
  was: string;
  /** The planned recipe's id and createdAt. Left out when none is saved. */
  made?: string;
  /** Where to say what was made instead */
  elseHref: string;
}) {
  // /components shows it twice, so the id can't be fixed.
  const id = useId();
  return (
    <section className={styles.ask} aria-labelledby={id}>
      <h2 id={id}>{heading}</h2>
      {/* As on a night's page: made anew when the plan changes, and never
          refilled on Back. */}
      <form
        key={was}
        action={action}
        autoComplete="off"
        className={styles.form}
      >
        <input type="hidden" name="was" value={was} />
        <div className={styles.tiles}>
          {made && (
            <ChoiceTile
              stickerId="loved-it"
              label="Made it"
              name="made"
              value={made}
            />
          )}
          <ChoiceTile
            stickerId="something-else"
            label="Made something else"
            href={elseHref}
          />
          <ChoiceTile
            stickerId="ate-out"
            label="Ate out"
            name="kind"
            value="ate-out"
          />
          <ChoiceTile
            stickerId="leftovers"
            label="Had leftovers"
            name="kind"
            value="leftovers"
          />
        </div>
      </form>
    </section>
  );
}
