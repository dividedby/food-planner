"use client";

import { useActionState } from "react";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StickerPicker } from "@/components/StickerPicker";
import { FIELDS } from "@/lib/recipes/categories";
import type { StickerId } from "@/lib/stickers";
import type { DetailsState } from "../../actions";
import { fieldsFor, Problem, SourceFields, useAttempt } from "../../fields";
import styles from "../../recipes.module.css";

const EMPTY: DetailsState = { errors: {}, values: {} };

export function EditForm({
  save,
  recipeId,
  made,
  saved,
  sticker,
  sources,
}: {
  /** The action, bound to the recipe by the page (see fields.tsx) */
  save: (prev: DetailsState, data: FormData) => Promise<DetailsState>;
  recipeId: number;
  /** When the recipe was saved, so the action knows it's the same one */
  made: number;
  /** What's saved now, and the same as the action compares it */
  saved: { values: Record<string, string>; was: string };
  sticker: StickerId;
  sources: string[];
}) {
  const [state, action, pending] = useActionState(save, EMPTY);
  const attempt = useAttempt(state);
  const { errors, message, existingId } = state;
  // After a refusal the form stays on what it was typed over.
  const { values, was } =
    state.was === undefined ? saved : { values: state.values, was: state.was };
  const wrong = FIELDS.find((name) => errors[name]);
  const fields = fieldsFor(errors, values, wrong);

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="made" value={state.gone ?? made} />
      <div key={attempt} className={styles.form}>
        <input type="hidden" name="was" value={was} />
        {message ? (
          <Problem>
            <p>{message}</p>
            {!state.gone && (
              <>
                <p>Copy what you need, then start again from the latest.</p>
                {/* A full load, so the form starts over */}
                <a href={`/recipes/${recipeId}/edit`} className={styles.link}>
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
        <SourceFields
          fields={fields}
          sources={sources}
          existingId={existingId}
        />
        <StickerPicker
          name="sticker"
          current={sticker}
          defaultValue={values.sticker}
          error={errors.sticker}
          autoFocus={wrong === "sticker"}
        />
      </div>
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save details"}
      </PrimaryButton>
    </form>
  );
}
