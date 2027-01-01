"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { findRecipeByUrl, listSources, saveRecipe } from "@/lib/db/recipes";
import {
  formValues,
  parseRecipeForm,
  type FormState,
} from "@/lib/recipes/form";

// What each form already saved, so sending it twice saves once. Memory is
// enough, as there is only ever one app container (ADR 0004).
const saved = new Map<string, number>();
const REMEMBERED = 200;

/** The form's own token with what it says: an edited resend isn't a repeat. */
function sendKey(data: FormData, values: Record<string, string>) {
  const token = data.get("token");
  if (typeof token !== "string" || !token) return null;
  return createHash("sha256")
    .update(JSON.stringify([token, values]))
    .digest("base64");
}

function remember(key: string, id: number) {
  saved.set(key, id);
  if (saved.size > REMEMBERED) saved.delete(saved.keys().next().value!);
}

export async function createRecipe(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data);
  const key = sendKey(data, values);

  // Nothing here waits, so no other request runs between a check and the save.
  let id = key ? saved.get(key) : undefined;
  if (id === undefined) {
    const db = getDb();
    const parsed = parseRecipeForm(data, listSources(db));
    if (!parsed.ok) return { errors: parsed.errors, values };

    const { url } = parsed.recipe;
    const existingId = url ? findRecipeByUrl(db, url) : undefined;
    if (existingId !== undefined) {
      const errors = { url: "You already saved a recipe with this address." };
      return { errors, values, existingId };
    }
    id = saveRecipe(db, parsed.recipe, new Date());
    if (key) remember(key, id);
  }

  revalidatePath("/recipes");
  redirect(`/recipes/${id}`);
}
