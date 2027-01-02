"use client";

import { useActionState } from "react";
import { fieldsFor, useAttempt } from "@/app/recipes/fields";
import kitchen from "@/app/kitchen/kitchen.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { PrimaryButton } from "@/components/PrimaryButton";
import { addSomething, type ExtraState } from "../actions";

export function AddForm({
  token,
}: {
  /** So sending it twice adds one */
  token: string;
}) {
  const [state, action, pending] = useActionState(
    addSomething,
    { errors: {}, values: {} } as ExtraState,
    "/list/add",
  );
  const attempt = useAttempt(state);
  const { errors, values, message } = state;
  const wrong = errors.what ? "what" : errors.amount ? "amount" : undefined;
  const fields = fieldsFor(errors, values, wrong);

  return (
    <>
      <Done of={attempt} className={kitchen.done}>
        {message}
      </Done>
      <form action={action} className={kitchen.form}>
        <input type="hidden" name="token" defaultValue={state.token ?? token} />
        <div key={attempt} className={kitchen.form}>
          {fields.text("what", "What?", {
            list: "kitchen-foods",
            autoComplete: "off",
          })}
          {fields.text("amount", "How much? (optional)", {
            autoComplete: "off",
          })}
        </div>
        <PrimaryButton type="submit" disabled={pending}>
          Add
        </PrimaryButton>
      </form>
    </>
  );
}
