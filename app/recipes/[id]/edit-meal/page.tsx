import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { simpleWas } from "@/lib/db/recipes";
import { SAME_STICKER } from "@/lib/recipes/categories";
import { simpleLines } from "@/lib/recipes/simple";
import { suggestSticker } from "@/lib/recipes/sticker";
import { changeSimpleMeal } from "../../actions";
import styles from "../../recipes.module.css";
import { SimpleForm } from "../../simple/SimpleForm";
import { findRecipe } from "../find";

export const metadata: Metadata = { title: "Edit this meal" };

// A recipe with steps isn't sent away: a form posted just as someone added them
// has to be shown with what was typed.
export default async function EditMeal({
  params,
}: PageProps<"/recipes/[id]/edit-meal">) {
  const recipe = await findRecipe(params);
  const { need, extras } = simpleLines(recipe);
  const href = `/recipes/${recipe.id}`;

  return (
    <>
      <FarmHeader scene="hills" title="Edit this meal" animal="hen" />
      <main className={styles.page}>
        <SimpleForm
          save={changeSimpleMeal.bind(null, recipe.id)}
          made={recipe.createdAt.getTime()}
          saved={{
            was: simpleWas(recipe),
            values: {
              title: recipe.title,
              need: need.join("\n"),
              extras: extras.join("\n"),
              sticker: SAME_STICKER,
            },
          }}
          sticker={recipe.sticker ?? "something-else"}
          suggested={suggestSticker(recipe.title, need).sticker}
          again={`${href}/edit-meal`}
          closed={
            recipe.kind === "simple"
              ? undefined
              : "This one has steps, so it’s changed as a recipe."
          }
        />
        <Link href={href} className={styles.link}>
          Back to the meal
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
