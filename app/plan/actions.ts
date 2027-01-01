"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { getDb } from "@/lib/db/client";
import { changePlan, type PlanChoice } from "@/lib/db/nights";
import { today } from "@/lib/today";
import { isPlanDay } from "@/lib/week";

// The shapes `planWas` and a recipe's button send.
const WAS = /^(open|leftovers|eating-out|dinner( \d{1,9} \d{1,15})?)$/;
const RECIPE = /^(\d{1,9}) (\d{1,15})$/;

/** The button that was tapped: a recipe, or one of the others. */
function readChoice(data: FormData): PlanChoice | undefined {
  const recipe = data.get("recipe");
  if (recipe !== null) {
    const found = RECIPE.exec(String(recipe));
    if (!found) return;
    const [, recipeId, made] = found.map(Number);
    return { kind: "dinner", recipeId, made };
  }
  const kind = data.get("kind");
  if (kind === "leftovers" || kind === "eating-out") return { kind };
  if (kind === "clear") return { kind: null };
}

/** Every button on a night's page. */
export async function planDinner(date: string, data: FormData) {
  const was = String(data.get("was"));
  const choice = readChoice(data);
  // The bound date comes back from the browser too.
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  if (!WAS.test(was) || !choice) redirect("/plan", RedirectType.replace);

  const result = changePlan(getDb(), date, was, choice, today());
  revalidatePath("/plan", "layout");
  if (result === "saved") {
    redirect(`/plan?week=${date}&saved=${date}`, RedirectType.replace);
  }
  // A fixed night's page says why on its own.
  const did = result === "fixed" ? "" : `?did=${result}`;
  redirect(`/plan/${date}${did}`, RedirectType.replace);
}
