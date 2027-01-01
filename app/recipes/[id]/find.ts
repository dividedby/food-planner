import { notFound } from "next/navigation";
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
