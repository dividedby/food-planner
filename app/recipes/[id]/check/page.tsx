import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { claudeStatus } from "@/lib/claude";
import { getDb } from "@/lib/db/client";
import { mayBeSent } from "@/lib/recipes/look";
import { checkWording } from "../../actions";
import styles from "../../recipes.module.css";
import { findRecipe } from "../find";
import { CheckForm } from "./CheckForm";

export const metadata: Metadata = { title: "Check the wording" };

// Only the form's button asks Claude. Opening this page costs nothing.
export default async function Check({
  params,
}: PageProps<"/recipes/[id]/check">) {
  const recipe = await findRecipe(params);
  const simple = recipe.kind === "simple";
  const { on, paused, note } = claudeStatus(getDb());
  const off = !mayBeSent(recipe)
    ? "This one is from Delish, so it isn’t sent to Claude."
    : !on
      ? "Claude isn’t set up."
      : paused
        ? note
        : undefined;

  return (
    <>
      <FarmHeader scene="hills" title="Check the wording" animal="hen" />
      <main className={styles.page}>
        <h2>{recipe.title}</h2>
        <CheckForm
          check={checkWording.bind(null, recipe.id)}
          made={recipe.createdAt.getTime()}
          token={randomUUID()}
          off={off}
          note={note}
          reads={simple ? "the ingredients" : "the ingredients and steps"}
        />
        <Link href={`/recipes/${recipe.id}`} className={styles.link}>
          {simple ? "Back to the meal" : "Back to the recipe"}
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
