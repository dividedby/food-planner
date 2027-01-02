"use client";

import Link from "next/link";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { PrimaryButton } from "@/components/PrimaryButton";
import { WordsToCheck } from "@/components/WordsToCheck";
import type { CheckState } from "../../actions";
import { Problem, useAttempt } from "../../fields";
import styles from "../../recipes.module.css";

export function CheckForm({
  check,
  made,
  token,
  off,
  note,
  reads,
}: {
  check: (prev: CheckState, data: FormData) => Promise<CheckState>;
  made: number;
  /** Tells a second send of this form from a new one */
  token: string;
  /** Why no look is offered, when none is */
  off?: string;
  /** What to say about Claude's spending */
  note?: string;
  /** What's sent of it, in words */
  reads: string;
}) {
  const [state, action] = useActionState(check, {});
  const attempt = useAttempt(state);
  const { asked, nothing, message, gone } = state;

  return (
    <form action={action} className={styles.form}>
      <input type="hidden" name="made" value={gone ?? made} />
      <input type="hidden" name="token" defaultValue={token} />
      <div key={attempt} className={styles.form}>
        {message && (
          <Problem>
            <p>{message}</p>
          </Problem>
        )}
        {nothing && (
          <p role="status" className={styles.block}>
            Nothing to clear up.
          </p>
        )}
        {asked ? (
          <>
            <div className={styles.block}>
              <WordsToCheck asked={asked} />
            </div>
            <Button busy="Saving…">Save</Button>
          </>
        ) : off ? (
          <p className={styles.block}>{off}</p>
        ) : (
          !nothing &&
          !gone && (
            <>
              <p>
                Claude reads {reads}, and asks about any words that could be
                clearer. Nothing changes until you save.
              </p>
              {note && <p>{note}</p>}
              <Button step="look" busy="Checking…">
                Check the wording
              </Button>
            </>
          )
        )}
      </div>
      {gone && (
        <Link href="/recipes" className={styles.link}>
          Back to Recipes
        </Link>
      )}
    </form>
  );
}

function Button({
  step,
  busy,
  children,
}: {
  step?: string;
  busy: string;
  children: string;
}) {
  const { pending } = useFormStatus();
  return (
    <>
      {/* Not the button's own name and value: a disabled button sends none. */}
      {step && <input type="hidden" name="step" value={step} />}
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? busy : children}
      </PrimaryButton>
    </>
  );
}
