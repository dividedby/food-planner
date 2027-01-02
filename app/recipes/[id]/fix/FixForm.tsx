"use client";

import { useActionState } from "react";
import { PrimaryButton } from "@/components/PrimaryButton";
import { MAX, type Category } from "@/lib/recipes/categories";
import type { FixDraft, Row } from "@/lib/recipes/form";
import type { FixState } from "../../actions";
import {
  FactFields,
  FieldError,
  fieldsFor,
  Problem,
  useAttempt,
} from "../../fields";
import styles from "../../recipes.module.css";

const EMPTY: FixState = { errors: {} };

export function FixForm({
  save,
  recipeId,
  made,
  saved,
  sizes,
  categories,
}: {
  /** The action, bound to the recipe by the page (see fields.tsx) */
  save: (prev: FixState, data: FormData) => Promise<FixState>;
  recipeId: number;
  /** When the recipe was saved, so the action knows it's the same one */
  made: number;
  /** The Original as it is now */
  saved: FixDraft & { was: string };
  /** The size a line's amount is for, by its id, when that isn't the recipe's */
  sizes: Record<string, number>;
  categories: Category[];
}) {
  const [state, action, pending] = useActionState(save, EMPTY);
  const attempt = useAttempt(state);
  const { errors, message } = state;
  // After a refusal the form stays on what it was typed over.
  const draft = state.draft ?? saved;

  const order = [
    "title",
    "category",
    "also",
    "servings",
    "handsOnMinutes",
    "totalMinutes",
    "ingredients",
    ...draft.ingredients.map((_, i) => `ingredient-${i}`),
    "steps",
    ...draft.steps.map((_, i) => `step-${i}`),
  ];
  const wrong = order.find((name) => errors[name]);
  const fields = fieldsFor(errors, draft.values, wrong);

  const control = (name: "ingredient" | "step", props: object) =>
    name === "step" ? (
      <textarea
        name="stepText"
        rows={3}
        className={styles.input}
        maxLength={MAX.steps.length}
        {...props}
      />
    ) : (
      <input
        type="text"
        name="ingredientText"
        className={styles.input}
        maxLength={MAX.ingredients.length}
        {...props}
      />
    );

  const addLine = (name: "ingredient" | "step", where: string, of?: string) => (
    <details>
      <summary className={styles.summary}>
        {where}
        {of && <span className={styles.unseen}> {of}</span>}
      </summary>
      <input type="hidden" name={`${name}Id`} value="" />
      {control(name, { "aria-label": `New ${name}` })}
    </details>
  );

  const section = (
    name: "ingredient" | "step",
    heading: string,
    rows: Row[],
    group: "ingredients" | "steps",
  ) => (
    <div className={styles.block}>
      <h2>{heading}</h2>
      <FieldError name={group}>{errors[group]}</FieldError>
      {addLine(
        name,
        rows.length ? "Add a line at the top" : "Add a line",
        `of the ${group}`,
      )}
      <ol className={styles.rows}>
        {rows.map((row, i) => {
          const key = `${name}-${i}`;
          const invalid = fields.invalid(key);
          const size = sizes[row.id];
          const about = [
            i === 0 && errors[group]
              ? `${group}-error`
              : invalid["aria-describedby"],
            size && `${key}-size`,
          ].filter(Boolean);
          return (
            <li key={row.id || key}>
              <input type="hidden" name={`${name}Id`} value={row.id} />
              {control(name, {
                "aria-label": `${heading.slice(0, -1)} ${i + 1}`,
                defaultValue: row.text,
                ...invalid,
                "aria-describedby": about.join(" ") || undefined,
                autoFocus: invalid.autoFocus || (i === 0 && wrong === group),
              })}
              {size && (
                <small id={`${key}-size`}>This amount is for {size}.</small>
              )}
              {fields.error(key)}
              {addLine(name, "Add a line below", `${name} ${i + 1}`)}
            </li>
          );
        })}
      </ol>
    </div>
  );

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="made" value={state.gone ?? made} />
      <div key={attempt} className={styles.form}>
        <input type="hidden" name="was" value={draft.was} />
        {message ? (
          <Problem>
            <p>{message}</p>
            {!state.gone && (
              <>
                <p>Copy what you need, then start again from the latest.</p>
                {/* A full load, so the form starts over */}
                <a href={`/recipes/${recipeId}/fix`} className={styles.link}>
                  Start again from the latest
                </a>
              </>
            )}
          </Problem>
        ) : (
          wrong && (
            <p role="alert" className={`${styles.block} ${styles.error}`}>
              Not saved yet. Check the marked fields.
            </p>
          )
        )}
        <div className={styles.block}>
          <FactFields fields={fields} categories={categories} />
        </div>
        <small>Clear a line to remove it.</small>
        {section("ingredient", "Ingredients", draft.ingredients, "ingredients")}
        {section("step", "Steps", draft.steps, "steps")}
      </div>
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save the fix"}
      </PrimaryButton>
    </form>
  );
}
