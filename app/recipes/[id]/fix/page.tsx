import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { listCategories } from "@/lib/db/categories";
import { getDb } from "@/lib/db/client";
import { categoryIds, pickerValues } from "@/lib/recipes/categories";
import { fixOriginal } from "../../actions";
import styles from "../../recipes.module.css";
import { findVersioned } from "../find";
import { FixForm } from "./FixForm";

export const metadata: Metadata = { title: "Fix the Original" };

export default async function Fix({ params }: PageProps<"/recipes/[id]/fix">) {
  const recipe = await findVersioned(params);
  const { title, original } = recipe;
  const text = (value?: string | number) => String(value ?? "");
  const href = `/recipes/${recipe.id}`;
  const categories = listCategories(getDb());

  return (
    <>
      <FarmHeader scene="hills" title="Fix the Original" animal="hen" />
      <main className={styles.page}>
        <p>Make the Original match where it came from.</p>
        <Link href={`${href}/change`} className={styles.link}>
          Cooked it differently? Change our version
        </Link>
        <FixForm
          save={fixOriginal.bind(null, recipe.id)}
          recipeId={recipe.id}
          made={recipe.createdAt.getTime()}
          categories={categories}
          sizes={Object.fromEntries(
            original.ingredients.flatMap(({ id, at }) =>
              at && at !== original.servings ? [[id, at]] : [],
            ),
          )}
          saved={{
            was: JSON.stringify({ title, original }),
            values: {
              title,
              ...pickerValues("category", categoryIds(original), categories),
              servings: text(original.servings),
              handsOnMinutes: text(original.handsOnMinutes),
              totalMinutes: text(original.totalMinutes),
            },
            ingredients: original.ingredients,
            steps: original.steps,
          }}
        />
        <Link href={`${href}?tab=original`} className={styles.link}>
          Back to the recipe
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
