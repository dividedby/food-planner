"use client";

import { useActionState } from "react";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StickerPicker } from "@/components/StickerPicker";
import { FIELDS } from "@/lib/recipes/categories";
import type { FormState } from "@/lib/recipes/form";
import { createRecipe } from "../actions";
import { FactFields, fieldsFor, SourceFields, useAttempt } from "../fields";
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
  const attempt = useAttempt(state);

  const { errors, values, existingId } = state;
  const wrong = FIELDS.find((name) => errors[name]);
  const fields = fieldsFor(errors, values, wrong);

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="token" defaultValue={token} />
      <div key={attempt} className={styles.form}>
        {wrong && (
          <p role="alert" className={`${styles.block} ${styles.error}`}>
            Not saved yet. Check the marked fields.
          </p>
        )}

        <SourceFields
          fields={fields}
          sources={sources}
          existingId={existingId}
        />

        <div className={styles.block}>
          <FactFields fields={fields} />
          {fields.area("ingredients", "Ingredients, one per line", 8)}
          {fields.area("steps", "Steps, one per line", 8)}
        </div>

        <StickerPicker
          name="sticker"
          defaultValue={values.sticker}
          error={errors.sticker}
          autoFocus={wrong === "sticker"}
        />
      </div>
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save recipe"}
      </PrimaryButton>
    </form>
  );
}
