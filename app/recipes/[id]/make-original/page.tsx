import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getDb } from "@/lib/db/client";
import { getChanges, getOurVersion, originalWas } from "@/lib/db/recipes";
import { canMakeOriginal, typedByHand } from "@/lib/recipes/make-original";
import { ourSize } from "@/lib/recipes/our-version";
import { makeThisOriginal } from "../../actions";
import styles from "../../recipes.module.css";
import { findVersioned } from "../find";

export const metadata: Metadata = { title: "Make this the original?" };

// Only the form's POST writes. Opening this page changes nothing.
export default async function MakeOriginal({
  params,
  searchParams,
}: PageProps<"/recipes/[id]/make-original">) {
  const recipe = await findVersioned(params);
  const query = await searchParams;
  const saved = getChanges(getDb(), recipe.id);
  const can = canMakeOriginal(recipe, saved);
  const size = ourSize(saved)?.servings;
  const href = `/recipes/${recipe.id}`;

  return (
    <>
      <FarmHeader scene="hills" title="Make this the original?" animal="cow" />
      <main className={styles.page}>
        {query.did === "stale" && (
          <p role="alert" className={`${styles.block} ${styles.error}`}>
            This recipe changed since the page was opened, so nothing was saved.
            This is the latest.
          </p>
        )}
        {can ? (
          <>
            <div className={styles.block}>
              <h2>{getOurVersion(getDb(), recipe.id).title}</h2>
              <p>
                Our version takes the Original’s place. The old Original is gone
                for good, and there’s no undo.
              </p>
              <p>
                Changes marked Keep it become part of the recipe, and are no
                longer listed. One that no longer fits, or a size we’ve since
                replaced, is dropped.
              </p>
              <p>
                What stays: our notes, changes marked Not again or not marked
                yet, and what past dinners say. A change that would no longer
                read the same is kept as a note.
              </p>
              {size && <p>Our size, for {size}, stays a change.</p>}
            </div>
            <form
              action={makeThisOriginal.bind(null, recipe.id)}
              className={styles.form}
            >
              <input
                type="hidden"
                name="made"
                value={recipe.createdAt.getTime()}
              />
              <input
                type="hidden"
                name="was"
                value={originalWas(recipe, saved)}
              />
              <PrimaryButton type="submit">
                Make this the original
              </PrimaryButton>
            </form>
          </>
        ) : (
          <p className={styles.block}>
            {typedByHand(recipe)
              ? "Our version has no changes to make the original."
              : "This recipe is from a website, so its Original stays as it is."}
          </p>
        )}
        <Link href={href} className={styles.link}>
          {can ? "No, go back" : "Back to the recipe"}
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
