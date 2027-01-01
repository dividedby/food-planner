"use client";

import { useActionState } from "react";
import { fieldsFor, useAttempt } from "@/app/recipes/fields";
import type { FormState } from "@/lib/recipes/form";
import { Done } from "./Done";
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
  // Without JavaScript the form posts to a clean address, so an older "added"
  // message there can't take focus from this one's answer.
  const [state, action, pending] = useActionState(
    save,
    EMPTY,
    `/settings/food-rules?form=${name}`,
  );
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
      <Done of={attempt} className={styles.done}>
        {message}
      </Done>
    </form>
  );
}
