import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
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
          saved={{
            was: JSON.stringify({ title, original }),
            values: {
              title,
              category: text(original.category),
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
