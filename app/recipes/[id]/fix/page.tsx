import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { listCategories } from "@/lib/db/categories";
import { getDb } from "@/lib/db/client";
import { categoryIds, shownCategories } from "@/lib/recipes/categories";
import { fixOriginal } from "../../actions";
import styles from "../../recipes.module.css";
import { findRecipe } from "../find";
import { FixForm } from "./FixForm";

export const metadata: Metadata = { title: "Fix a mistake" };

export default async function Fix({ params }: PageProps<"/recipes/[id]/fix">) {
  const recipe = await findRecipe(params);
  const { title, original } = recipe;
  const text = (value?: string | number) => String(value ?? "");
  const href = `/recipes/${recipe.id}`;
  const categories = listCategories(getDb());
  // The select holds the main one, or the next when that one's removed.
  const [main] = shownCategories(categoryIds(original), categories);

  return (
    <>
      <FarmHeader scene="hills" title="Fix a mistake" animal="hen" />
      <main className={styles.page}>
        <p>Make the Original match where it came from.</p>
        <Link href={`${href}/change`} className={styles.link}>
          Cooked it differently? Use Change it
        </Link>
        <FixForm
          save={fixOriginal.bind(null, recipe.id)}
          recipeId={recipe.id}
          made={recipe.createdAt.getTime()}
          categories={categories}
          saved={{
            was: JSON.stringify({ title, original }),
            values: {
              title,
              category: text(main?.id),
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
