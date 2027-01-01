"use server";

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/lib/db/client";
import {
  addChange,
  correctOriginal,
  deleteRecipe,
  findRecipeByUrl,
  getChanges,
  getOurVersion,
  getRecipe,
  listSources,
  saveRecipe,
  setVerdict,
  updateRecipeDetails,
  type RecipeDraft,
} from "@/lib/db/recipes";
import type { RecipeBody } from "@/lib/db/schema";
import { CHANGE_VALUES, isVerdict } from "@/lib/recipes/categories";
import {
  fixDraft,
  formValues,
  parseChangeForm,
  parseDetailsForm,
  parseFixForm,
  parseRecipeForm,
  type FixDraft,
  type FormState,
} from "@/lib/recipes/form";
import { today } from "@/lib/today";

// The recipe each form already saved to, so sending it twice saves once. Memory
// is enough, as there is only ever one app container (ADR 0004). Nothing below
// waits, so no other request runs between a check and its save.
const sent = new Map<string, number>();
const REMEMBERED = 200;

/** The form's own token with what it says: an edited resend isn't a repeat. */
function sendKey(data: FormData, says: unknown) {
  const token = data.get("token");
  if (typeof token !== "string" || !token) return null;
  return createHash("sha256")
    .update(JSON.stringify([token, says]))
    .digest("base64");
}

function remember(key: string | null, recipeId: number) {
  if (!key) return;
  sent.set(key, recipeId);
  if (sent.size > REMEMBERED) sent.delete(sent.keys().next().value!);
}

/**
 * The recipe a form was made for, unless it's been deleted. The next recipe
 * saved can get a deleted one's id, so the id alone isn't enough.
 */
function formRecipe(recipeId: number, data: FormData) {
  if (!Number.isSafeInteger(recipeId)) return undefined;
  const recipe = getRecipe(getDb(), recipeId);
  return recipe && String(recipe.createdAt.getTime()) === data.get("made")
    ? recipe
    : undefined;
}

// Given back to the form, so sending it again can't reach a recipe that took
// the deleted one's id.
const madeOf = (data: FormData) => String(data.get("made"));

const GONE = "Someone deleted this recipe, so nothing was saved.";
const STALE =
  "Someone else saved this recipe while you were typing, so nothing was saved. Your text is still here.";

/** What a form's hidden `was` field says the person was looking at. */
function seen(was: string) {
  try {
    return JSON.parse(was) || {};
  } catch {
    return {};
  }
}

export async function createRecipe(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data);
  const key = sendKey(data, values);

  let id = key ? sent.get(key) : undefined;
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
    remember(key, id);
  }

  revalidatePath("/recipes");
  redirect(`/recipes/${id}`);
}

export async function addRecipeChange(
  recipeId: number,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, CHANGE_VALUES);
  const key = sendKey(data, [recipeId, data.get("what"), values]);

  // Checked first: sent again, a removed line is no longer there to check.
  let id = key ? sent.get(key) : undefined;
  if (id === undefined) {
    const db = getDb();
    const recipe = formRecipe(recipeId, data);
    if (!recipe)
      return { errors: {}, values, message: GONE, gone: madeOf(data) };

    const parsed = parseChangeForm(data);
    if (!parsed.ok) return { errors: parsed.errors, values };
    const { edit, note, verdict } = parsed;

    if (edit && ("line" in edit || "step" in edit)) {
      const { body } = getOurVersion(db, recipe.id);
      const [lines, lineId] =
        "line" in edit
          ? [body.ingredients, edit.line]
          : [body.steps, edit.step];
      const line = lines.find((item) => item.id === lineId);
      const problem = !line
        ? "That line is gone. Someone changed the recipe."
        : line.text !== data.get(`was-${lineId}`) &&
          `Someone changed that line. It now says “${line.text}”.`;
      if (problem) {
        // Shows the lines as they are now.
        revalidatePath(`/recipes/${recipe.id}/change`);
        return { errors: { line: problem }, values: { ...values, line: "" } };
      }
    }
    id = recipe.id;
    addChange(db, { recipeId: id, edit, note, verdict }, new Date());
    remember(key, id);
  }

  revalidatePath("/recipes");
  redirect(`/recipes/${id}`);
}

export async function setChangeVerdict(
  recipeId: number,
  changeId: number,
  data: FormData,
) {
  const recipe = formRecipe(recipeId, data);
  const verdict = data.get("verdict");
  if (
    recipe &&
    typeof verdict === "string" &&
    isVerdict(verdict) &&
    getChanges(getDb(), recipe.id).some((change) => change.id === changeId)
  ) {
    setVerdict(getDb(), changeId, verdict);
  }
  revalidatePath("/recipes");
}

export type FixState = {
  errors: Record<string, string>;
  message?: string;
  /** As in FormState */
  gone?: string;
  /** What was typed, and what it was typed over */
  draft?: FixDraft & { was: string };
};

// A line with an id has to be one of that list's, once.
function ownsLines(draft: RecipeDraft, original: RecipeBody) {
  return (["ingredients", "steps"] as const).every((list) => {
    const left = new Set(original[list].map((line) => line.id));
    return draft[list].every(({ id }) => id === undefined || left.delete(id));
  });
}

export async function fixOriginal(
  recipeId: number,
  _prev: FixState,
  data: FormData,
): Promise<FixState> {
  const was = String(data.get("was"));
  const draft = { ...fixDraft(data), was };
  const recipe = formRecipe(recipeId, data);
  if (!recipe) return { errors: {}, draft, message: GONE, gone: madeOf(data) };

  const parsed = parseFixForm(draft);
  if (!parsed.ok) return { errors: parsed.errors, draft };

  const { title, original } = recipe;
  const expected = seen(was);
  if (
    isDeepStrictEqual(expected, { title, original }) &&
    !ownsLines(parsed.correction.original, original)
  ) {
    const message =
      "Those lines aren’t part of this recipe. Nothing was saved.";
    return { errors: {}, draft, message };
  }
  if (!correctOriginal(getDb(), recipe.id, parsed.correction, expected)) {
    return { errors: {}, draft, message: STALE };
  }

  revalidatePath("/recipes");
  redirect(`/recipes/${recipe.id}?tab=original`);
}

export type DetailsState = FormState & { was?: string };

export async function saveDetails(
  recipeId: number,
  _prev: DetailsState,
  data: FormData,
): Promise<DetailsState> {
  const values = formValues(data);
  const was = String(data.get("was"));
  const refuse = (errors: Record<string, string>, message?: string) => ({
    errors,
    values,
    was,
    message,
  });
  const db = getDb();
  const recipe = formRecipe(recipeId, data);
  if (!recipe) return { ...refuse({}, GONE), gone: madeOf(data) };

  const { title, body } = getOurVersion(db, recipe.id);
  const parsed = parseDetailsForm(data, listSources(db), {
    title,
    category: body.category,
    ingredients: body.ingredients.map((line) => line.text),
  });
  if (!parsed.ok) return refuse(parsed.errors);

  const { url } = parsed.details;
  const existingId =
    url && url !== recipe.url ? findRecipeByUrl(db, url, recipe.id) : undefined;
  if (existingId !== undefined) {
    const errors = { url: "You already saved a recipe with this address." };
    return { ...refuse(errors), existingId };
  }
  if (!updateRecipeDetails(db, recipe.id, parsed.details, seen(was))) {
    return refuse({}, STALE);
  }

  revalidatePath("/recipes");
  redirect(`/recipes/${recipe.id}`);
}

export async function removeRecipe(recipeId: number, data: FormData) {
  const recipe = formRecipe(recipeId, data);
  if (recipe) {
    deleteRecipe(getDb(), recipe.id, today());
    // A form that saved it mustn't lead to it, or to whatever gets its id.
    for (const [key, id] of sent) if (id === recipe.id) sent.delete(key);
  }
  revalidatePath("/recipes");
  redirect("/recipes");
}
