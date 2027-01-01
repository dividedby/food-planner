"use client";

// What the recipe forms share. All of them work before JavaScript loads: errors
// keep what was typed and focus goes to the first one.
//
// An action for useActionState is bound in the server page, never in these
// client components: React can't finish rendering a posted form's answer when
// the binding is new on every render.

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChoiceRadio } from "@/components/ChoiceRadio";
import type { sources as sourceTable } from "@/lib/db/schema";
import {
  ALSO,
  ANSWERS,
  NO_SOURCE,
  SOURCE_KINDS,
  type Category,
} from "@/lib/recipes/categories";
import styles from "./recipes.module.css";

/**
 * Goes up with each answer. As a key, it remounts the fields with what was
 * typed, since React resets a form after its action, and moves focus.
 */
export function useAttempt(state: object) {
  const [seen, setSeen] = useState({ state, attempt: 0 });
  if (seen.state !== state) setSeen({ state, attempt: seen.attempt + 1 });
  return seen.attempt;
}

/** An alert that belongs to no one field, so it takes focus itself. */
export function Problem({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div
      ref={ref}
      role="alert"
      tabIndex={-1}
      autoFocus
      className={`${styles.block} ${styles.problem}`}
    >
      {children}
    </div>
  );
}

export function FieldError({
  name,
  children,
}: {
  name: string;
  children: ReactNode;
}) {
  return (
    children && (
      <p id={`${name}-error`} className={styles.error}>
        {children}
      </p>
    )
  );
}

/** The props and parts of each field, from what the action answered. */
export function fieldsFor(
  errors: Record<string, string>,
  values: Record<string, string>,
  /** The first field with an error */
  wrong: string | undefined,
  /** Notes that aren't errors, by field */
  hints: Record<string, string> = {},
) {
  const invalid = (name: string) => ({
    autoFocus: name === wrong,
    "aria-invalid": errors[name] ? true : undefined,
    "aria-describedby":
      [errors[name] && `${name}-error`, hints[name] && `${name}-hint`]
        .filter(Boolean)
        .join(" ") || undefined,
  });
  const control = (name: string) => ({
    name,
    className: styles.input,
    defaultValue: values[name],
    ...invalid(name),
  });
  /** What goes under a field: its error and its note */
  const error = (name: string) => (
    <>
      <FieldError name={name}>{errors[name]}</FieldError>
      {hints[name] && <small id={`${name}-hint`}>{hints[name]}</small>}
    </>
  );
  const text = (name: string, label: string, props?: object) => (
    <div className={styles.field}>
      <label className={styles.field}>
        {label}
        <input type="text" {...control(name)} {...props} />
      </label>
      {error(name)}
    </div>
  );
  const number = (name: string, label: string) =>
    text(name, label, { inputMode: "numeric" });
  const area = (name: string, label: string, rows: number, props?: object) => (
    <div className={styles.field}>
      <label className={styles.field}>
        {label}
        <textarea rows={rows} {...control(name)} {...props} />
      </label>
      {error(name)}
    </div>
  );
  /** The main category in a select, and under it the others to tick. */
  const category = (name: string, label: string, list: Category[]) => {
    const live = list.filter((one) => !one.removed);
    const ticked = live.some((one) => values[ALSO + one.id]);
    return (
      <>
        <div className={styles.field}>
          <label className={styles.field}>
            {label}
            <select {...control(name)}>
              <option value="">None</option>
              {live.map((one) => (
                <option key={one.id} value={one.id}>
                  {one.label}
                </option>
              ))}
            </select>
          </label>
          {error(name)}
        </div>
        <details open={ticked || Boolean(errors.also)}>
          <summary className={styles.summary}>More categories</summary>
          <FieldError name="also">{errors.also}</FieldError>
          {/* The main one too: without JavaScript this can't follow the
              select, and ticking it changes nothing. */}
          <div
            role="group"
            aria-label="More categories"
            className={styles.ticks}
          >
            {live.map((one, i) => (
              <label key={one.id} className={styles.pick}>
                <input
                  type="checkbox"
                  name={ALSO + one.id}
                  defaultChecked={Boolean(values[ALSO + one.id])}
                  {...(i === 0 && invalid("also"))}
                />
                <span>{one.label}</span>
              </label>
            ))}
          </div>
        </details>
      </>
    );
  };
  return {
    errors,
    values,
    hints,
    wrong,
    invalid,
    control,
    error,
    text,
    number,
    area,
    category,
  };
}
type Fields = ReturnType<typeof fieldsFor>;

/** The names used before, offered as the field is typed in and listed. */
function Used({ id, names }: { id: string; names: string[] }) {
  return (
    <>
      <datalist id={id}>
        {names.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      {names.length > 0 && <small>Used before: {names.join(", ")}</small>}
    </>
  );
}

function AddressError({
  error,
  existingId,
}: {
  error?: string;
  /** The saved recipe that already has this address */
  existingId?: number;
}) {
  return (
    error && (
      <p id="url-error" className={styles.error}>
        {error}{" "}
        {existingId !== undefined && (
          <Link href={`/recipes/${existingId}`} className={styles.link}>
            See the saved recipe
          </Link>
        )}
      </p>
    )
  );
}

/**
 * "Where’s it from?" as the typed form asks it: the question, then only the
 * answer's fields. Every field is always in the form and CSS shows the chosen
 * answer's, so it works before JavaScript and switching loses nothing.
 */
export function TypedSourceFields({
  fields: { errors, values, wrong, control, text, error },
  sources,
  existingId,
  focus,
}: {
  fields: Fields;
  /** The sources used before */
  sources: Pick<typeof sourceTable.$inferSelect, "kind" | "name">[];
  /** The saved recipe that already has this address */
  existingId?: number;
  /** Move to the question, as when this screen has just been asked for */
  focus?: boolean;
}) {
  const question = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) question.current?.focus();
  }, [focus]);
  const used = (kind: string) =>
    sources.filter((one) => one.kind === kind).map((one) => one.name);

  return (
    <div className={`${styles.form} ${styles.answers}`}>
      <fieldset
        className={styles.group}
        aria-describedby={errors.sourceKind ? "sourceKind-error" : undefined}
      >
        <legend>
          <h2 ref={question} tabIndex={-1} autoFocus={focus}>
            Where’s it from?
          </h2>
        </legend>
        <div className={styles.four}>
          {Object.entries(ANSWERS).map(([kind, { label, sticker }], i) => (
            <ChoiceRadio
              key={kind}
              name="sourceKind"
              value={kind}
              label={label}
              stickerId={sticker}
              defaultChecked={values.sourceKind === kind}
              autoFocus={i === 0 && wrong === "sourceKind"}
            />
          ))}
        </div>
        {error("sourceKind")}
      </fieldset>

      <div data-answer="book" className={styles.block}>
        {text("bookName", "Which book?", { list: "used-books" })}
        <Used id="used-books" names={used("book")} />
        {text("sourceDetail", "Page")}
      </div>
      <div data-answer="person" className={styles.block}>
        {text("personName", "Who?", { list: "used-people" })}
        <Used id="used-people" names={used("person")} />
      </div>
      <div data-answer="website" className={styles.block}>
        <div className={styles.field}>
          <label className={styles.field}>
            Web address
            {/* Not type="url": the browser would stop Save, without a word,
                over an address left under another answer. */}
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              {...control("url")}
            />
          </label>
          <AddressError error={errors.url} existingId={existingId} />
        </div>
      </div>
    </div>
  );
}

export function SourceFields({
  fields: { errors, values, wrong, control, text, error },
  sources,
  existingId,
}: {
  fields: Fields;
  /** Names of the sources used before */
  sources: string[];
  /** The saved recipe that already has this address */
  existingId?: number;
}) {
  return (
    <>
      <fieldset
        className={styles.group}
        aria-describedby={errors.sourceKind ? "sourceKind-error" : undefined}
      >
        <legend>Where’s it from?</legend>
        <div className={styles.four}>
          {Object.entries(SOURCE_KINDS).map(([kind, { label, sticker }], i) => (
            <ChoiceRadio
              key={kind}
              name="sourceKind"
              value={kind}
              label={label}
              stickerId={sticker}
              defaultChecked={values.sourceKind === kind}
              autoFocus={i === 0 && wrong === "sourceKind"}
            />
          ))}
        </div>
        {/* Radios can't be unpicked, so this is how to take a kind back */}
        {values.sourceKind && (
          <div className={styles.none}>
            <ChoiceRadio
              name="sourceKind"
              value={NO_SOURCE}
              label="No source"
              defaultChecked={values.sourceKind === NO_SOURCE}
            />
          </div>
        )}
        {error("sourceKind")}
      </fieldset>

      <div className={styles.block}>
        {text("sourceName", "Book, person or site", { list: "used-sources" })}
        <Used id="used-sources" names={sources} />
        {text("sourceDetail", "Page or details")}
        <div className={styles.field}>
          <label className={styles.field}>
            Web address
            <input type="url" {...control("url")} />
          </label>
          <AddressError error={errors.url} existingId={existingId} />
        </div>
      </div>
    </>
  );
}

/** The title and the facts under it. */
export function FactFields({
  fields,
  categories,
  children,
}: {
  fields: Fields;
  categories: Category[];
  /** Goes under the title */
  children?: ReactNode;
}) {
  // A note or what's wrong with Servings needs the whole width, so then the
  // numbers stack.
  const noted =
    Boolean(fields.errors.servings) ||
    ["servings", "handsOnMinutes", "totalMinutes"].some(
      (name) => fields.hints[name],
    );
  return (
    <>
      {fields.text("title", "Title", { required: true })}
      {children}
      {fields.category("category", "Category", categories)}
      <div className={noted ? styles.form : styles.three}>
        {fields.number("servings", "Servings")}
        {fields.number("handsOnMinutes", "Hands-on minutes")}
        {fields.number("totalMinutes", "Total minutes")}
      </div>
    </>
  );
}
