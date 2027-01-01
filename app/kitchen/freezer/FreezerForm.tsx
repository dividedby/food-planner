"use client";

// The one form for freezing something, freezing some and changing what's
// frozen. Its action is bound by the server page (app/recipes/fields.tsx).

import { useActionState, type ReactNode } from "react";
import { FieldError, fieldsFor, useAttempt } from "@/app/recipes/fields";
import recipes from "@/app/recipes/recipes.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { Unit } from "@/lib/kitchen/freezer";
import type { Place } from "@/lib/kitchen/items";
import type { FreezeState } from "../actions";
import styles from "../kitchen.module.css";

const LEFT = { have: "Have some", low: "A little", out: "None" };
const ORDER = ["food", "amount", "unit", "day", "left"];

export function FreezerForm({
  save,
  permalink,
  token,
  units,
  initial,
  food,
  left,
  button,
  quiet,
  children,
}: {
  save: (prev: FreezeState, data: FormData) => Promise<FreezeState>;
  /** Where the form posts before JavaScript loads */
  permalink: string;
  /** For a form that adds a row, so sending it twice adds one */
  token?: string;
  /** From the server, since the list comes with the food catalog */
  units: Unit[];
  /** What the fields start with */
  initial: Record<string, string>;
  /** Asks what food it is, and stays open for the next one */
  food?: boolean;
  /** Asks what's left there */
  left?: Place;
  button: string;
  /** Leaves the page's PrimaryButton to something else */
  quiet?: boolean;
  /** Hidden fields */
  children?: ReactNode;
}) {
  const [state, action, pending] = useActionState(
    save,
    { errors: {}, values: {} } as FreezeState,
    permalink,
  );
  const attempt = useAttempt(state);
  const { errors, message } = state;
  const values = { ...initial, ...state.values };
  const wrong = ORDER.find((name) => errors[name]);
  const fields = fieldsFor(errors, values, wrong);

  return (
    <>
      {food && (
        <Done of={attempt} className={styles.done}>
          {message}
        </Done>
      )}
      <form action={action} className={styles.form}>
        {token && (
          <input
            type="hidden"
            name="token"
            defaultValue={state.token ?? token}
          />
        )}
        {children}
        <div key={attempt} className={styles.form}>
          {food &&
            fields.text("food", "What food?", {
              list: "kitchen-foods",
              autoComplete: "off",
            })}
          <div className={styles.amount}>
            {fields.text("amount", "How much?", { autoComplete: "off" })}
            <div className={recipes.field}>
              <label className={recipes.field}>
                Unit
                <select {...fields.control("unit")}>
                  <option value="">None</option>
                  {units.map((unit) => (
                    <option key={unit} value={unit}>
                      {unit}
                    </option>
                  ))}
                </select>
              </label>
              {fields.error("unit")}
            </div>
          </div>
          {fields.text("day", "Day frozen", { type: "date" })}
          {left && (
            <fieldset
              className={styles.where}
              aria-describedby={errors.left ? "left-error" : undefined}
            >
              <legend>What’s left in the {left}?</legend>
              {Object.entries(LEFT).map(([level, words]) => (
                <label key={level}>
                  <input
                    type="radio"
                    name="left"
                    value={level}
                    required
                    defaultChecked={values.left === level}
                    autoFocus={wrong === "left" && level === "have"}
                  />
                  {words}
                </label>
              ))}
              <FieldError name="left">{errors.left}</FieldError>
            </fieldset>
          )}
        </div>
        {quiet ? (
          <button type="submit" className={styles.secondary} disabled={pending}>
            {button}
          </button>
        ) : (
          <PrimaryButton type="submit" disabled={pending}>
            {button}
          </PrimaryButton>
        )}
      </form>
    </>
  );
}
