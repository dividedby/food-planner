"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { coveredByAllergies, type Kind } from "@/lib/allergy/check";
import { CHOICES, ruleName, typedRules } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import {
  addFoodRule,
  getAllergies,
  getFoodsToAvoid,
  markAllergiesAnswered,
  removeFoodRule,
} from "@/lib/db/household";
import { formValues, type FormState } from "@/lib/recipes/form";

// Nothing here needs a token: adding twice and removing twice change nothing.

const PAGE = "/settings/food-rules";

// The List says each dinner's warning.
function changed() {
  revalidatePath(PAGE);
  revalidatePath("/list");
}

/** What a typed food is called on the allergy list. */
const ruleNames = (typed: string) =>
  typedRules("allergy", typed)!.keys.map(ruleName).join(" and ");

/** True when the allergies already cover a food, however it was named. */
function isAllergy(typed: string, allergies: readonly string[]) {
  const found = typedRules("allergy", typed);
  return found?.keys.every((key) => allergies.includes(key)) ?? false;
}

// An allergy takes a food to avoid with it when it covers all of it, such as
// shrimp under shellfish.
function add(kind: Kind, keys: string[]) {
  const db = getDb();
  for (const key of keys) addFoodRule(db, kind, key, new Date());
  const rules = { allergies: getAllergies(db), avoid: getFoodsToAvoid(db) };
  for (const key of coveredByAllergies(rules)) {
    removeFoodRule(db, "avoid", key);
  }
}

/** Back to the page, which says what happened and takes focus there. */
function done(did: "added" | "removed" | "none", kind: Kind, key = "") {
  changed();
  const said = new URLSearchParams({ did, list: kind, key });
  redirect(`${PAGE}?${said}`, RedirectType.replace);
}

// A bound argument comes back from the browser, so it's checked like any field.
const isKind = (kind: string): kind is Kind =>
  kind === "allergy" || kind === "avoid";

/** One of the buttons. */
export async function addChosen(kind: Kind, data: FormData) {
  const key = data.get("key");
  const chosen = isKind(kind) && CHOICES[kind].find((choice) => choice === key);
  if (!chosen) return;
  add(kind, [chosen]);
  done("added", kind, chosen);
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
  const db = getDb();
  const allergies = getAllergies(db) ?? [];
  const found = typedRules(kind, typed, allergies);
  if (!found) {
    return refuse(
      "Picnic doesn’t know that food, so it can’t check for it yet.",
    );
  }

  const names = found.keys.map(ruleName).join(" and ");
  const avoided = getFoodsToAvoid(db);
  let message = found.note ?? `Added ${names}.`;
  if (isAllergy(typed, allergies)) {
    message =
      kind === "allergy"
        ? `Already on the list: ${names}.`
        : `Already on your allergy list: ${ruleNames(typed)}.`;
  } else if (
    kind === "avoid" &&
    coveredByAllergies({ allergies, avoid: found.keys }).length ===
      found.keys.length
  ) {
    message = `Your allergies already cover ${names}, so it isn’t listed twice.`;
  } else {
    if (kind === "avoid" && found.keys.every((key) => avoided.includes(key))) {
      message = `Already on the list: ${names}.`;
    }
    add(kind, found.keys);
  }

  changed();
  return { errors: {}, values: {}, message };
}

/** "No allergies here". With some on the list, it changes nothing. */
export async function answerNone() {
  markAllergiesAnswered(getDb(), new Date());
  done("none", "allergy");
}

/** Any stored key can go, including one Picnic no longer knows. */
export async function removeRule(kind: Kind, key: string) {
  if (!isKind(kind)) redirect(PAGE);
  removeFoodRule(getDb(), kind, String(key));
  done("removed", kind, String(key));
}
