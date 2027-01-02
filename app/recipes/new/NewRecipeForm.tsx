"use client";

// New recipe in one form and one action, so every screen of it works before
// JavaScript loads: paste a link, check what was found, save. A link that can't
// be read leads to the whole form, which is also how to type one in.

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { ChoiceRadio } from "@/components/ChoiceRadio";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StickerPicker } from "@/components/StickerPicker";
import { WordsToCheck } from "@/components/WordsToCheck";
import {
  FIELDS,
  MAKE_FOR,
  NO_SOURCE,
  type Category,
} from "@/lib/recipes/categories";
import type { AddState } from "@/lib/recipes/form";
import type { sources as sourceTable } from "@/lib/db/schema";
import { addRecipe } from "../actions";
import {
  FactFields,
  FieldError,
  fieldsFor,
  Problem,
  SourceFields,
  TypedSourceFields,
  useAttempt,
} from "../fields";
import styles from "../recipes.module.css";

type Source = Pick<typeof sourceTable.$inferSelect, "kind" | "name">;

const SOURCE_FIELDS = ["sourceKind", "sourceName", "sourceDetail", "url"];

export function NewRecipeForm({
  start,
  token,
  sources,
  categories,
  claude = { looks: false },
}: {
  /** Whether Claude can look, and what to say about its spending */
  claude?: { looks: boolean; note?: string };
  /** The screen to open on */
  start: "start" | "typed";
  /** Tells a second send of this form from a new one */
  token: string;
  /** The sources used before */
  sources: Source[];
  categories: Category[];
}) {
  const [state, action, pending] = useActionState(addRecipe, {
    view: start,
    // Opened on typing, as "Type or paste it in" does with an empty box
    asked: start === "typed",
    errors: {},
    values: {},
  });
  const attempt = useAttempt(state);
  const note = state.note ?? claude.note;

  return (
    // On the check screen the browser's own checks could stop Save without a
    // word, over a field in the closed section. The server shows the problem.
    <form
      action={action}
      noValidate={state.view === "check"}
      className={styles.form}
    >
      <input type="hidden" name="token" defaultValue={token} />
      <div key={attempt} className={styles.form}>
        {state.view === "start" ? (
          <Start state={state} pending={pending} note={note} />
        ) : (
          <Recipe
            state={state}
            sources={sources}
            categories={categories}
            pending={pending}
            looks={claude.looks}
            note={note}
          />
        )}
      </div>
    </form>
  );
}

function Start({
  state,
  pending,
  note,
}: {
  state: AddState;
  pending: boolean;
  note?: string;
}) {
  const { errors, values, existingId } = state;
  return (
    <>
      <input type="hidden" name="step" value="read" />
      {/* Typing now would be lost: the answer holds what was sent. Unlike
          `disabled`, `inert` leaves the values in the form. */}
      <div inert={pending} className={`${styles.block} ${styles.start}`}>
        <h2>Got a link?</h2>
        <div className={styles.field}>
          <label className={styles.field}>
            Paste it here
            <input
              type="text"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              name="link"
              className={styles.input}
              defaultValue={values.link}
              autoFocus={Boolean(errors.link)}
              aria-invalid={errors.link ? true : undefined}
              aria-describedby={
                errors.link ? "link-error link-help" : "link-help"
              }
            />
          </label>
          <FieldError name="link">{errors.link}</FieldError>
          {existingId !== undefined && <SavedLink id={existingId} />}
        </div>
        <small id="link-help">We’ll fetch the recipe. You check it.</small>
      </div>
      {note && <p>{note}</p>}
      <GoButton />
      {/* A button, so the link in the box comes along */}
      <button
        type="submit"
        name="from"
        value="type"
        disabled={pending}
        className={`${styles.link} ${styles.center} ${styles.plain}`}
      >
        Type or paste it in
      </button>
    </>
  );
}

/** The check screen, and the whole form for when there's nothing to check. */
function Recipe({
  state,
  sources,
  categories,
  pending,
  looks,
  note,
}: {
  state: AddState;
  sources: Source[];
  categories: Category[];
  pending: boolean;
  looks: boolean;
  note?: string;
}) {
  const { view, errors, values, existingId, read, notice, hints } = state;
  const { titleLine, titleAnswered, words, looked, unsaved } = state;
  const check = view === "check";
  const wrong = FIELDS.find((name) => errors[name]);
  // Just after a link is tried, the message on top takes focus instead.
  const fields = fieldsFor(errors, values, read ? undefined : wrong, hints);
  const source = check ? (
    <SourceFields
      fields={fields}
      sources={[...new Set(sources.map(({ name }) => name))]}
      existingId={existingId}
    />
  ) : (
    <TypedSourceFields
      fields={fields}
      sources={sources}
      existingId={existingId}
      focus={state.asked}
    />
  );
  const lists = (
    <>
      {fields.area("ingredients", "Ingredients, one per line", 8)}
      {titleLine !== undefined && <TitleAgain line={titleLine} />}
      {words && words.length > 0 && (
        <>
          {/* The title's question takes focus when it's up too. */}
          {unsaved && titleLine === undefined && (
            <Problem>
              <p>Not saved yet. Check the words below, then save.</p>
            </Problem>
          )}
          <WordsToCheck asked={words} />
        </>
      )}
      {fields.area("steps", "Steps, one per line", 8)}
    </>
  );

  const said = notice && (
    <>
      <p>{notice.text}</p>
      {notice.retry && <RetryButton />}
    </>
  );

  return (
    <>
      {/* Enter presses the first button in a form: keep that "Save", not "Try
          again" or "Leave it out". */}
      {(titleLine !== undefined || (!check && notice?.retry)) && (
        <button
          type="submit"
          className={styles.unseen}
          tabIndex={-1}
          aria-hidden="true"
        >
          Save recipe
        </button>
      )}
      {state.tried && <input type="hidden" name="tried" value={state.tried} />}
      {looked?.map((line) => (
        <input key={line} type="hidden" name="looked" value={line} />
      ))}
      {titleAnswered && titleLine === undefined && (
        <>
          <input type="hidden" name="titleLine" value={titleAnswered.line} />
          <input
            type="hidden"
            name="titleAnswer"
            value={titleAnswered.answer}
          />
        </>
      )}
      {state.tooLong?.map((list) => (
        <input key={list} type="hidden" name="tooLong" value={list} />
      ))}
      {check && <Found focus={read} partial={notice?.text} />}
      {!check &&
        notice &&
        (read ? (
          <Problem>{said}</Problem>
        ) : (
          // Still true after a refused save, which has its own alert.
          <div className={`${styles.block} ${styles.problem}`}>{said}</div>
        ))}
      {wrong && !read && (
        <p role="alert" className={`${styles.block} ${styles.error}`}>
          Not saved yet. Check the marked fields.
        </p>
      )}

      <div inert={pending} className={styles.form}>
        {!check && source}
        <div className={styles.block}>
          <FactFields fields={fields} categories={categories}>
            {check && (
              <div>
                <From values={values} />
                <details open={SOURCE_FIELDS.some((name) => errors[name])}>
                  <summary className={styles.summary}>
                    Change where it’s from
                  </summary>
                  <div className={styles.form}>{source}</div>
                </details>
              </div>
            )}
          </FactFields>
          <MakeFor fields={fields} />
          {lists}
        </div>
        <StickerPicker
          name="sticker"
          defaultValue={values.sticker}
          suggested={state.suggested}
          error={errors.sticker}
          autoFocus={!read && wrong === "sticker"}
        />
      </div>
      {note && <p>{note}</p>}
      <SaveButton looks={looks} />
      {(check || notice || values.url) && (
        // A full load, so the form starts over.
        // eslint-disable-next-line @next/next/no-html-link-for-pages
        <a href="/recipes/new" className={`${styles.link} ${styles.center}`}>
          Start over
        </a>
      )}
    </>
  );
}

/** Asks before saving the title as an ingredient. Either button saves. */
function TitleAgain({ line }: { line: string }) {
  const { pending } = useSending();
  return (
    <Problem>
      {/* The line asked about: an answer counts for no other. */}
      <input type="hidden" name="titleLine" value={line} />
      <p>The first line, “{line}”, is the same as the title.</p>
      <div className={styles.two}>
        {[
          ["drop", "Leave it out"],
          ["keep", "Keep it"],
        ].map(([value, label]) => (
          <button
            key={value}
            type="submit"
            name="titleAnswer"
            value={value}
            disabled={pending}
            className={styles.secondary}
          >
            {label}
          </button>
        ))}
      </div>
    </Problem>
  );
}

/** The size our version is made for. The Original is saved as written. */
function MakeFor({
  fields: { errors, values, wrong, error },
}: {
  fields: ReturnType<typeof fieldsFor>;
}) {
  const picked = values.makeFor ?? "";
  return (
    <fieldset
      className={`${styles.group} ${styles.makeFor}`}
      aria-describedby={errors.makeFor ? "makeFor-error" : undefined}
    >
      <legend>Make our version for</legend>
      <div className={styles.four}>
        {["", ...MAKE_FOR].map((value, i) => (
          <ChoiceRadio
            key={value}
            name="makeFor"
            value={value}
            label={value || "As written"}
            defaultChecked={picked === value}
            autoFocus={i === 0 && wrong === "makeFor"}
          />
        ))}
      </div>
      {error("makeFor")}
    </fieldset>
  );
}

/** The top of the check screen, which takes focus when it first shows. */
function Found({ focus, partial }: { focus?: boolean; partial?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <div className={styles.block}>
      <h2
        ref={ref}
        tabIndex={-1}
        autoFocus={focus}
        aria-describedby={partial ? "partial" : undefined}
      >
        Here’s what we found. Give it a look, then save.
      </h2>
      {partial && <p id="partial">{partial}</p>}
    </div>
  );
}

/** "From Moon Kitchen", going by the source fields as they were sent. */
function From({ values }: { values: Record<string, string> }) {
  const { sourceKind, sourceName, url = "" } = values;
  const host = URL.canParse(url)
    ? new URL(url).hostname.replace(/^www\./, "")
    : "";
  // A book or a person is never credited by the address.
  const name =
    sourceName?.trim() ||
    (sourceKind === "book" || sourceKind === "person" ? "" : host);
  return (
    name &&
    sourceKind !== NO_SOURCE && (
      <p>
        From <b>{name}</b>
      </p>
    )
  );
}

function SavedLink({ id }: { id: number }) {
  return (
    <Link href={`/recipes/${id}`} className={styles.link}>
      See the saved recipe
    </Link>
  );
}

/** Whether the form is being sent, and if that's to read a link. */
function useSending() {
  const { pending, data } = useFormStatus();
  const reading = data?.get("step") === "read" && !data.has("from");
  return { pending, reading };
}

function GoButton() {
  const { pending, reading } = useSending();
  return (
    <PrimaryButton type="submit" disabled={pending}>
      {pending && reading ? "Fetching…" : "Go"}
    </PrimaryButton>
  );
}

function RetryButton() {
  const { pending, reading } = useSending();
  return (
    <button
      type="submit"
      name="step"
      value="read"
      // Reading the page may be what fills the title in.
      formNoValidate
      disabled={pending}
      className={styles.secondary}
    >
      {pending && reading ? "Fetching…" : "Try again"}
    </button>
  );
}

function SaveButton({ looks }: { looks: boolean }) {
  const { pending, reading } = useSending();
  // Only the server knows whether this save will look, so one wording for both.
  const busy = looks ? "One moment…" : "Saving…";
  return (
    <PrimaryButton type="submit" disabled={pending}>
      {pending && !reading ? busy : "Save recipe"}
    </PrimaryButton>
  );
}
