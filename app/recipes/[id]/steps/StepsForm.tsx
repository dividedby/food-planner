"use client";

import { useActionState } from "react";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { SimpleState } from "@/lib/recipes/simple";
import { fieldsFor, Problem, useAttempt } from "../../fields";
import styles from "../../recipes.module.css";

const EMPTY: SimpleState = { errors: {}, values: {} };

export function StepsForm({
  save,
  made,
  was,
  size,
  closed,
}: {
  /** The action, bound to the meal by the page (see fields.tsx) */
  save: (prev: SimpleState, data: FormData) => Promise<SimpleState>;
  made: number;
  /** The meal as the page shows it */
  was: string;
  /** The number last eating, which our version will be for */
  size?: number;
  /** Why steps can't be added. What was typed still shows. */
  closed?: string;
}) {
  const [state, action, pending] = useActionState(save, EMPTY);
  const attempt = useAttempt(state);
  if (closed && state === EMPTY) {
    return <p className={styles.block}>{closed}</p>;
  }

  const { errors, values, message } = state;
  const fields = fieldsFor(errors, values, errors.steps ? "steps" : undefined);

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="made" value={state.gone ?? made} />
      <input type="hidden" name="size" value={size ?? ""} />
      <div key={attempt} className={styles.form}>
        <input type="hidden" name="was" value={state.was ?? was} />
        {message && (
          <Problem>
            <p>{message}</p>
          </Problem>
        )}
        <div className={styles.block}>
          {fields.area("steps", "Steps, one per line", 8)}
        </div>
      </div>
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Add steps"}
      </PrimaryButton>
    </form>
  );
}
