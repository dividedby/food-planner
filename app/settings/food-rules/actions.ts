"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Kind } from "@/lib/allergy/check";
import { CHOICES, ruleName, typedRules } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import {
  addFoodRule,
  getAllergies,
  getFoodsToAvoid,
  markAllergiesAnswered,
  removeFoodRule,
} from "@/lib/db/household";
import { getFood } from "@/lib/ingredients";
import { formValues, type FormState } from "@/lib/recipes/form";

// Nothing here needs a token: adding twice and removing twice change nothing.

const PAGE = "/settings/food-rules";

/** What a typed food is called on the allergy list. */
const ruleNames = (typed: string) =>
  typedRules("allergy", typed)!.keys.map(ruleName).join(" and ");

/** True when the allergies already cover a food, however it was named. */
function isAllergy(typed: string, allergies: readonly string[]) {
  const found = typedRules("allergy", typed);
  return found?.keys.every((key) => allergies.includes(key)) ?? false;
}

// An allergy takes a food to avoid with it, also one kept under another key,
// such as egg whites under eggs.
function add(kind: Kind, keys: string[]) {
  const db = getDb();
  for (const key of keys) addFoodRule(db, kind, key, new Date());
  const allergies = getAllergies(db) ?? [];
  for (const key of getFoodsToAvoid(db)) {
    const food = key.startsWith("food:") && getFood(key.slice("food:".length));
    if (food && isAllergy(food.name, allergies)) {
      removeFoodRule(db, "avoid", key);
    }
  }
}

// A bound argument comes back from the browser, so it's checked like any field.
const isKind = (kind: string): kind is Kind =>
  kind === "allergy" || kind === "avoid";

/** One of the buttons. */
export async function addChosen(kind: Kind, data: FormData) {
  const key = data.get("key");
  const chosen = isKind(kind) && CHOICES[kind].find((choice) => choice === key);
  if (chosen) add(kind, [chosen]);
  revalidatePath(PAGE);
}

/** "Another food". */
export async function addTyped(
  kind: Kind,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  if (!isKind(kind)) return { errors: {}, values: {} };
  const name = `${kind}Food`;
  const values = formValues(data, [name]);
  const typed = values[name] ?? "";
  const refuse = (error: string) => ({ errors: { [name]: error }, values });
  if (!typed.trim()) return refuse("Type a food first.");
  const found = typedRules(kind, typed);
  if (!found) {
    return refuse(
      "Picnic doesn’t know that food, so it can’t check for it yet.",
    );
  }

  const db = getDb();
  const names = found.keys.map(ruleName).join(" and ");
  let message = found.note ?? `Added ${names}.`;
  if (isAllergy(typed, getAllergies(db) ?? [])) {
    message =
      kind === "allergy"
        ? `Already on the list: ${names}.`
        : `Already on your allergy list: ${ruleNames(typed)}.`;
  } else {
    const avoided = getFoodsToAvoid(db);
    if (kind === "avoid" && found.keys.every((key) => avoided.includes(key))) {
      message = `Already on the list: ${names}.`;
    }
    add(kind, found.keys);
  }

  revalidatePath(PAGE);
  return { errors: {}, values: {}, message };
}

/** "No allergies here". With some on the list, it changes nothing. */
export async function answerNone() {
  markAllergiesAnswered(getDb(), new Date());
  revalidatePath(PAGE);
}

/** Any stored key can go, including one Picnic no longer knows. */
export async function removeRule(kind: Kind, key: string) {
  if (isKind(kind)) removeFoodRule(getDb(), kind, String(key));
  revalidatePath(PAGE);
  redirect(PAGE);
}
