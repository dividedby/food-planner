"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { ChoiceRadio } from "@/components/ChoiceRadio";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StickerPicker } from "@/components/StickerPicker";
import {
  CATEGORIES,
  FIELDS,
  SOURCE_KINDS,
  type Field,
} from "@/lib/recipes/categories";
import type { FormState } from "@/lib/recipes/form";
import { createRecipe } from "../actions";
import styles from "../recipes.module.css";

const EMPTY: FormState = { errors: {}, values: {} };

export function NewRecipeForm({
  token,
  sources,
}: {
  /** Tells a second send of this form from a new one */
  token: string;
  /** Names of the sources used before */
  sources: string[];
}) {
  const [state, action, pending] = useActionState(createRecipe, EMPTY);
  // A new key for each answer remounts the fields with what was typed, since
  // React resets a form after its action, and moves focus to the first error.
  const [seen, setSeen] = useState({ state, attempt: 0 });
  if (seen.state !== state) setSeen({ state, attempt: seen.attempt + 1 });

  const { errors, values, existingId } = state;
  const wrong = FIELDS.find((name) => errors[name]);

  const control = (name: Field) => ({
    name,
    className: styles.input,
    defaultValue: values[name],
    autoFocus: name === wrong,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });
  const error = (name: Field) =>
    errors[name] && (
      <p id={`${name}-error`} className={styles.error}>
        {errors[name]}
      </p>
    );
  const text = (name: Field, label: string, props?: object) => (
    <div className={styles.field}>
      <label className={styles.field}>
        {label}
        <input type="text" {...control(name)} {...props} />
      </label>
      {error(name)}
    </div>
  );
  const number = (name: Field, label: string) =>
    text(name, label, { inputMode: "numeric" });
  const area = (name: Field, label: string, rows: number) => (
    <div className={styles.field}>
      <label className={styles.field}>
        {label}
        <textarea rows={rows} {...control(name)} />
      </label>
      {error(name)}
    </div>
  );

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="token" defaultValue={token} />
      <div key={seen.attempt} className={styles.form}>
        {wrong && (
          <p role="alert" className={`${styles.block} ${styles.error}`}>
            Not saved yet. Check the marked fields.
          </p>
        )}

        <fieldset
          className={styles.group}
          aria-describedby={errors.sourceKind ? "sourceKind-error" : undefined}
        >
          <legend>Where’s it from?</legend>
          <div className={styles.four}>
            {Object.entries(SOURCE_KINDS).map(([kind, { label, sticker }]) => (
              <ChoiceRadio
                key={kind}
                name="sourceKind"
                value={kind}
                label={label}
                stickerId={sticker}
                defaultChecked={values.sourceKind === kind}
              />
            ))}
          </div>
          {error("sourceKind")}
        </fieldset>

        <div className={styles.block}>
          {text("sourceName", "Book, person or site", {
            list: "used-sources",
          })}
          <datalist id="used-sources">
            {sources.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {sources.length > 0 && (
            <small>Used before: {sources.join(", ")}</small>
          )}
          {text("sourceDetail", "Page or details")}
          <div className={styles.field}>
            <label className={styles.field}>
              Web address
              <input type="url" {...control("url")} />
            </label>
            {errors.url && (
              <p id="url-error" className={styles.error}>
                {errors.url}{" "}
                {existingId !== undefined && (
                  <Link href={`/recipes/${existingId}`} className={styles.link}>
                    See the saved recipe
                  </Link>
                )}
              </p>
            )}
          </div>
        </div>

        <div className={styles.block}>
          {text("title", "Title", { required: true })}
          <div className={styles.field}>
            <label className={styles.field}>
              Category
              <select {...control("category")}>
                <option value="">None</option>
                {Object.entries(CATEGORIES).map(([id, label]) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {error("category")}
          </div>
          <div className={styles.three}>
            {number("servings", "Servings")}
            {number("handsOnMinutes", "Hands-on minutes")}
            {number("totalMinutes", "Total minutes")}
          </div>
          {area("ingredients", "Ingredients, one per line", 8)}
          {area("steps", "Steps, one per line", 8)}
        </div>

        <StickerPicker
          name="sticker"
          defaultValue={values.sticker}
          error={errors.sticker}
        />
      </div>
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save recipe"}
      </PrimaryButton>
    </form>
  );
}
