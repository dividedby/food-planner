"use client";

import { useActionState } from "react";
import { fieldsFor, useAttempt } from "@/app/recipes/fields";
import list from "@/app/recipes/recipes.module.css";
import { ChoiceRadio } from "@/components/ChoiceRadio";
import { Hearts } from "@/components/Hearts";
import { PrimaryButton } from "@/components/PrimaryButton";
import { RATINGS } from "@/lib/rating";
import { MAX } from "@/lib/recipes/categories";
import type { FormState } from "@/lib/recipes/form";
import styles from "../../plan.module.css";
import { EASE } from "../../said";

type Answers = Record<"rating" | "ease" | "tookMinutes" | "notes", string>;

export function RateForm({
  save,
  record,
  shown,
  asks,
  said,
}: {
  /** The action, bound to the night by the page (see recipes/fields.tsx) */
  save: (prev: FormState, data: FormData) => Promise<FormState>;
  /** What was recorded, so answers never land on another meal */
  record: string;
  /** The answers saved, which the fields start with */
  shown: Answers;
  asks: { ease: boolean; took: boolean };
  /** What the recipe says about the time */
  said?: string;
}) {
  const [state, action, pending] = useActionState(save, {
    errors: {},
    // The answers the fields start with stay with them, whatever is saved
    // meanwhile.
    values: { ...shown, shown: JSON.stringify(shown) },
  });
  const attempt = useAttempt(state);
  const { errors, values } = state;
  const wrong = ["tookMinutes", "notes"].find((name) => errors[name]);
  const fields = fieldsFor(
    errors,
    values,
    wrong,
    said ? { tookMinutes: said } : {},
  );
  // What the person first saw, kept over a refused save.
  const first: Answers = JSON.parse(values.shown);

  return (
    <form action={action} autoComplete="off" className={styles.rateForm}>
      <input type="hidden" name="record" value={values.record ?? record} />
      <input type="hidden" name="shown" value={JSON.stringify(first)} />
      <div key={attempt} className={list.form}>
        <fieldset className={list.group}>
          <legend>How was it?</legend>
          <div className={styles.ratings}>
            {Object.entries(RATINGS).map(([value, { word, hearts }]) => (
              <ChoiceRadio
                key={value}
                name="rating"
                value={value}
                label={word}
                picture={<Hearts count={hearts} />}
                defaultChecked={values.rating === value}
              />
            ))}
          </div>
          {first.rating && <NoAnswer name="rating" value={values.rating} />}
        </fieldset>

        {asks.ease && (
          <fieldset className={list.group}>
            <legend>Was it as easy as it said?</legend>
            <div className={styles.ease}>
              {Object.entries(EASE).map(([value, { answer }]) => (
                <ChoiceRadio
                  key={value}
                  name="ease"
                  value={value}
                  label={answer}
                  defaultChecked={values.ease === value}
                />
              ))}
            </div>
            {first.ease && <NoAnswer name="ease" value={values.ease} />}
          </fieldset>
        )}

        {asks.took &&
          fields.number("tookMinutes", "How long did it take? (minutes)")}
        {fields.area("notes", "Anything to remember?", 3, {
          maxLength: MAX.note,
        })}
      </div>
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? "Saving…" : "Save to the calendar"}
      </PrimaryButton>
    </form>
  );
}

/** Radios can't be unpicked, so this is how to take an answer back. */
function NoAnswer({ name, value }: { name: string; value?: string }) {
  return (
    <div className={list.none}>
      <ChoiceRadio
        name={name}
        value=""
        label="No answer"
        defaultChecked={value === ""}
      />
    </div>
  );
}
