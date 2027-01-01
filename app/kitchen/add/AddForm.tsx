"use client";

import Link from "next/link";
import { useActionState } from "react";
import { FieldError, fieldsFor, useAttempt } from "@/app/recipes/fields";
import { Done } from "@/app/settings/food-rules/Done";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { Place } from "@/lib/kitchen/items";
import type { FormState } from "@/lib/recipes/form";
import { addFood } from "../actions";
import styles from "../kitchen.module.css";

export function AddForm({
  place,
}: {
  /** From the address, if it named one */
  place: Place | "";
}) {
  const [state, action, pending] = useActionState(
    addFood,
    { errors: {}, values: { place } } as FormState,
    "/kitchen/add",
  );
  const attempt = useAttempt(state);
  const { errors, values, message } = state;
  const wrong = errors.food ? "food" : errors.place ? "place" : undefined;
  const fields = fieldsFor(errors, values, wrong);

  return (
    <>
      <Done of={attempt} className={styles.done}>
        {message}
      </Done>
      <form action={action} className={styles.form}>
        <div key={attempt} className={styles.form}>
          {fields.text("food", "What food?", {
            list: "kitchen-foods",
            autoComplete: "off",
          })}
          <fieldset
            className={styles.where}
            aria-describedby={errors.place ? "place-error" : undefined}
          >
            <legend>Where?</legend>
            {(["fridge", "pantry"] as const).map((one) => (
              <label key={one}>
                <input
                  type="radio"
                  name="place"
                  value={one}
                  required
                  defaultChecked={values.place === one}
                  autoFocus={wrong === "place" && one === "fridge"}
                />
                {one === "fridge" ? "Fridge" : "Pantry"}
              </label>
            ))}
            <FieldError name="place">{errors.place}</FieldError>
          </fieldset>
        </div>
        <PrimaryButton type="submit" disabled={pending}>
          Add food
        </PrimaryButton>
      </form>
      <Link
        href={values.place ? `/kitchen/${values.place}` : "/kitchen"}
        className={styles.link}
      >
        Done
      </Link>
    </>
  );
}
