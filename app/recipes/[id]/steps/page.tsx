import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { simpleWas } from "@/lib/db/recipes";
import { addMealSteps } from "../../actions";
import styles from "../../recipes.module.css";
import { findRecipe } from "../find";
import { StepsForm } from "./StepsForm";

export const metadata: Metadata = { title: "Add steps" };

// As on "Edit this meal", a recipe with steps isn't sent away.
export default async function Steps({
  params,
}: PageProps<"/recipes/[id]/steps">) {
  const recipe = await findRecipe(params);
  const simple = recipe.kind === "simple";
  const eating = recipe.lastPicks?.eating ?? undefined;
  // One is what's written.
  const size = eating && eating > 1 ? eating : undefined;

  return (
    <>
      <FarmHeader scene="hills" title="Add steps" animal="hen" />
      <main className={styles.page}>
        <h2>{recipe.title}</h2>
        {simple && (
          <>
            <p>
              This turns it into a recipe. Extras become optional ingredients,
              and amounts stay as written, for one person. There’s no way back.
            </p>
            <p>
              {size &&
                `Our version will be for ${size}, the number last eating. `}
              Nights already planned with it will stop buying their extras
              {size ? `, and buy for ${size}` : ""}.
            </p>
          </>
        )}
        <StepsForm
          save={addMealSteps.bind(null, recipe.id)}
          made={recipe.createdAt.getTime()}
          was={simpleWas(recipe)}
          size={size}
          closed={simple ? undefined : "This one already has steps."}
        />
        <Link href={`/recipes/${recipe.id}`} className={styles.link}>
          {simple ? "Back to the meal" : "Back to the recipe"}
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
