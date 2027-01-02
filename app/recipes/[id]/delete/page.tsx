import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getDb } from "@/lib/db/client";
import { getOurVersion } from "@/lib/db/recipes";
import { removeRecipe } from "../../actions";
import styles from "../../recipes.module.css";
import { findRecipe } from "../find";

export const metadata: Metadata = { title: "Delete it?" };

// Only the form's POST deletes. Opening this page changes nothing.
export default async function Delete({
  params,
}: PageProps<"/recipes/[id]/delete">) {
  const recipe = await findRecipe(params);
  const { title } = getOurVersion(getDb(), recipe.id);

  return (
    <>
      <FarmHeader scene="hills" title="Delete it?" animal="cow" />
      <main className={styles.page}>
        <div className={styles.block}>
          <h2>{title}</h2>
          <p>
            Past dinners keep their record, and upcoming nights open up again.
          </p>
          <p>There’s no undo.</p>
        </div>
        <form
          action={removeRecipe.bind(null, recipe.id)}
          className={styles.form}
        >
          <input type="hidden" name="made" value={recipe.createdAt.getTime()} />
          <PrimaryButton type="submit">
            {recipe.kind === "simple" ? "Delete meal" : "Delete recipe"}
          </PrimaryButton>
        </form>
        <Link href={`/recipes/${recipe.id}`} className={styles.link}>
          No, go back
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
