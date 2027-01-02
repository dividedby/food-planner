import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { getDb } from "@/lib/db/client";
import { getRecipe } from "@/lib/db/recipes";

/** The recipe in the address, or the "Nothing here" page. */
export async function findRecipe(params: Promise<{ id: string }>) {
  await connection();
  const { id } = await params;
  const recipe = /^\d{1,9}$/.test(id) && getRecipe(getDb(), Number(id));
  return recipe || notFound();
}

/**
 * For a page about a recipe's versions or source. A simple meal has one version
 * and no source, so it goes to its own page.
 */
export async function findVersioned(params: Promise<{ id: string }>) {
  const recipe = await findRecipe(params);
  if (recipe.kind === "simple") redirect(`/recipes/${recipe.id}`);
  return recipe;
}
