"use client";

import { useActionState } from "react";
import { ChoiceRadio } from "@/components/ChoiceRadio";
import { PrimaryButton } from "@/components/PrimaryButton";
import {
  CHANGE_VALUES,
  MAX,
  NOT_CHANGED,
  VERDICTS,
  type Category,
  type ChangeKind,
} from "@/lib/recipes/categories";
import type { FormState } from "@/lib/recipes/form";
import type { Scaled } from "@/lib/scale/line";
import { fieldsFor, Problem, useAttempt } from "../../fields";
import styles from "../../recipes.module.css";
import warnings from "../../warnings.module.css";

const EMPTY: FormState = { errors: {}, values: {} };

export function ChangeForm({
  save,
  made,
  night,
  token,
  what,
  lines,
  amounts,
  at,
  picked,
  categories,
  saved,
  wasCategories,
}: {
  /** The action, bound to the recipe by the page (see fields.tsx) */
  save: (prev: FormState, data: FormData) => Promise<FormState>;
  /** When the recipe was saved, so the action knows it's the same one */
  made: number;
  /** The night the change is for, when it's for one */
  night?: string;
  token: string;
  what: ChangeKind;
  /**
   * Our version's lines, when the change picks one. `shown` is a line at the
   * size picked; the action compares what's written.
   */
  lines: { id: string; text: string; shown?: Scaled }[];
  /** What to say about the size an ingredient's amounts are typed for */
  amounts?: string;
  /** That size, when it's a number of people */
  at?: number;
  /** The size picked, as in an address, to go back to it */
  picked: string;
  categories: Category[];
  /** What the fields start with, when this change starts from what's there */
  saved?: FormState["values"];
  /** Our version's categories, so a change made over old ones is refused */
  wasCategories?: string;
}) {
  const [state, action, pending] = useActionState(
    save,
    saved ? { errors: {}, values: saved } : EMPTY,
  );
  const attempt = useAttempt(state);
  const { errors, values, message } = state;
  const wrong = CHANGE_VALUES.find((name) => errors[name]);
  const hints: Record<string, string> = {
    ...(what === "note" && {
      note: "Added or swapped a food? Use Add or Swap so Picnic can check it.",
    }),
    ...(amounts && { text: amounts }),
  };
  const fields = fieldsFor(errors, values, wrong, hints);

  const picks = /^(replace|remove)-/.test(what);
  const writes = /^(add|replace)-/.test(what);
  const step = what.endsWith("-step");
  const noun = step ? "step" : "ingredient";
  const verdict = values.verdict || "keep";

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="token" defaultValue={token} />
      <input type="hidden" name="made" value={state.gone ?? made} />
      {night && <input type="hidden" name="night" value={night} />}
      <input type="hidden" name="what" value={what} />
      {wasCategories !== undefined && (
        <input type="hidden" name="was-categories" value={wasCategories} />
      )}
      {at && <input type="hidden" name="at" value={at} />}
      <input type="hidden" name="picked" value={picked} />
      <div key={attempt} className={styles.form}>
        {message ? (
          <Problem>{message}</Problem>
        ) : (
          (wrong || errors.what || errors.at) && (
            <p role="alert" className={`${styles.block} ${styles.error}`}>
              {errors.at
                ? "Not saved yet. Pick the size on the recipe again."
                : "Not saved yet. Check the marked fields."}
            </p>
          )
        )}

        {picks && (
          <fieldset
            className={styles.group}
            aria-describedby={errors.line ? "line-error" : undefined}
          >
            <legend>Which {noun}?</legend>
            {fields.error("line")}
            {lines.length === 0 && <p>There are none left to pick.</p>}
            {lines.map((line, i) => (
              <label key={line.id} className={styles.pick}>
                <input
                  type="radio"
                  name="line"
                  value={line.id}
                  defaultChecked={values.line === line.id}
                  autoFocus={i === 0 && wrong === "line"}
                />
                <span>
                  {line.shown?.text ?? line.text}
                  {line.shown?.status === "not-changed" && (
                    <small className={warnings.note}>{NOT_CHANGED}</small>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        {picks &&
          lines.map((line) => (
            <input
              key={line.id}
              type="hidden"
              name={`was-${line.id}`}
              value={line.text}
            />
          ))}

        {!what.startsWith("remove-") && (
          <div className={styles.block}>
            {writes &&
              (step
                ? fields.area("text", "The step", 3, {
                    maxLength: MAX.steps.length,
                  })
                : fields.text("text", "The ingredient, with how much", {
                    maxLength: MAX.ingredients.length,
                  }))}
            {what === "title" &&
              fields.text("value", "New title", { maxLength: MAX.title })}
            {what === "category" &&
              fields.category("value", "Category", categories)}
            {what === "servings" &&
              fields.number("value", "Servings the recipe makes")}
            {what === "scale" &&
              fields.number("value", "How many we make it for")}
            {what.endsWith("Minutes") &&
              fields.number(
                "value",
                what === "handsOnMinutes"
                  ? "Hands-on minutes"
                  : "Total minutes",
              )}
            {what === "note" &&
              fields.area("note", "Note", 4, { maxLength: MAX.note })}
          </div>
        )}

        <fieldset
          className={styles.group}
          aria-describedby={errors.verdict ? "verdict-error" : undefined}
        >
          <legend>Next time?</legend>
          <div className={styles.two}>
            {Object.entries(VERDICTS).map(([value, label]) => (
              <ChoiceRadio
                key={value}
                name="verdict"
                value={value}
                label={label}
                defaultChecked={verdict === value}
              />
            ))}
          </div>
          {fields.error("verdict")}
        </fieldset>
      </div>
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save change"}
      </PrimaryButton>
    </form>
  );
}
