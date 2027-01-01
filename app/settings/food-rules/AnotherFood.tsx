"use client";

import { useActionState } from "react";
import { fieldsFor, useAttempt } from "@/app/recipes/fields";
import type { FormState } from "@/lib/recipes/form";
import styles from "./food-rules.module.css";

const EMPTY: FormState = { errors: {}, values: {} };

export function AnotherFood({
  save,
  name,
  button,
}: {
  /** The action, bound to its list by the page (see app/recipes/fields.tsx) */
  save: (prev: FormState, data: FormData) => Promise<FormState>;
  name: string;
  button: string;
}) {
  const [state, action, pending] = useActionState(save, EMPTY);
  const attempt = useAttempt(state);
  const { errors, values, message } = state;
  const fields = fieldsFor(errors, values, errors[name] ? name : undefined);

  return (
    <form action={action} className={styles.another}>
      <div key={attempt}>
        {fields.text(name, "Another food", {
          list: "known-foods",
          maxLength: 100,
          autoComplete: "off",
        })}
      </div>
      <button type="submit" className={styles.secondary} disabled={pending}>
        {button}
      </button>
      {/* Always there, so a screen reader hears it change */}
      <p role="status">{message}</p>
    </form>
  );
}
