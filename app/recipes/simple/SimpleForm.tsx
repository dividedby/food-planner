"use client";

// A simple meal's form, new or saved. It works before JavaScript loads, as the
// recipe forms do (see ../fields.tsx).

import { useActionState } from "react";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StickerBlock } from "@/components/StickerBlock";
import { WordsToCheck } from "@/components/WordsToCheck";
import type { SimpleState } from "@/lib/recipes/simple";
import type { StickerId } from "@/lib/stickers";
import { fieldsFor, Problem, useAttempt } from "../fields";
import styles from "../recipes.module.css";

const EMPTY: SimpleState = { errors: {}, values: {} };

export function SimpleForm({
  save,
  token,
  night,
  made,
  saved = { values: {} },
  sticker,
  suggested,
  claude = { looks: false },
  again,
  closed,
}: {
  /** The action, bound to the meal by the page (see fields.tsx) */
  save: (prev: SimpleState, data: FormData) => Promise<SimpleState>;
  /** On a new meal, tells a second send of this form from a new one */
  token?: string;
  /** On a new meal made from a night, which saving goes on to plan */
  night?: string;
  /** On a saved one, when it was saved */
  made?: number;
  /** What's saved now, and the same as the action compares it */
  saved?: { values: Record<string, string>; was?: string };
  /** The sticker a saved meal has */
  sticker?: StickerId;
  /** What "Pick for me" would draw */
  suggested?: StickerId;
  /** Whether Claude can look, and what to say about its spending */
  claude?: { looks: boolean; note?: string };
  /** Where to start over from the latest */
  again?: string;
  /** Why this one can't be changed here. What was typed still shows. */
  closed?: string;
}) {
  const [state, action, pending] = useActionState(save, EMPTY);
  const attempt = useAttempt(state);
  if (closed && state === EMPTY) {
    return <p className={styles.block}>{closed}</p>;
  }

  const { errors, message, words, looked, unsaved } = state;
  // After a refusal the form stays on what it was typed over.
  const values = state === EMPTY ? saved.values : state.values;
  const was = state.was ?? saved.was;
  const wrong = ["title", "need", "extras", "sticker"].find(
    (name) => errors[name],
  );
  const fields = fieldsFor(errors, values, wrong, {
    need: "One per line. An amount is for one person, and you can leave it out.",
    extras: "One per line. We’ll ask which ones each time you plan it.",
  });
  const note = state.note ?? claude.note;

  return (
    <form action={action} className={styles.form}>
      {token && <input type="hidden" name="token" defaultValue={token} />}
      {night && <input type="hidden" name="night" value={night} />}
      {made !== undefined && (
        <input type="hidden" name="made" value={state.gone ?? made} />
      )}
      <div key={attempt} className={styles.form}>
        {was !== undefined && <input type="hidden" name="was" value={was} />}
        {looked?.map((line) => (
          <input key={line} type="hidden" name="looked" value={line} />
        ))}
        {message ? (
          <Problem>
            <p>{message}</p>
            {again && !state.gone && (
              <>
                <p>Copy what you need, then start again from the latest.</p>
                {/* A full load, so the form starts over */}
                <a href={again} className={styles.link}>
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
        {unsaved && (
          <Problem>
            <p>Not saved yet. Check the words below, then save.</p>
          </Problem>
        )}
        <div className={styles.block}>
          <h2>Something simple</h2>
          <p>A dinner that doesn’t need a recipe.</p>
          {fields.text("title", "What is it?", { required: true })}
          {fields.area("need", "What you need", 8)}
          {fields.area("extras", "Extras, if you want them", 8)}
        </div>
        {words && words.length > 0 && (
          <div className={styles.block}>
            <WordsToCheck asked={words} />
          </div>
        )}
        <StickerBlock
          name="sticker"
          current={sticker}
          suggested={state.suggested ?? suggested}
          defaultValue={values.sticker}
          error={errors.sticker}
          autoFocus={wrong === "sticker"}
        />
      </div>
      {note && <p>{note}</p>}
      <PrimaryButton type="submit" disabled={pending}>
        {pending
          ? claude.looks
            ? "One moment…"
            : "Saving…"
          : night
            ? "Save and plan it"
            : "Save"}
      </PrimaryButton>
    </form>
  );
}
