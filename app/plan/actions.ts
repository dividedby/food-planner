"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { isBadge } from "@/lib/badges";
import { getDb } from "@/lib/db/client";
import {
  changePlan,
  getNight,
  moveNight,
  setBadge,
  setLocked,
  type PlanChoice,
} from "@/lib/db/nights";
import { today } from "@/lib/today";
import { isPlanDay } from "@/lib/week";

// The shapes `planWas` and a recipe's button send.
const WAS = /^(open|leftovers|eating-out|dinner( \d{1,9} \d{1,15})?)$/;
const RECIPE = /^(\d{1,9}) (\d{1,15})$/;
// A night to move to, and its `was`.
const TARGET = /^(\d{4}-\d{2}-\d{2}) (.+)$/;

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

/**
 * "Move to" on a night's page, and a card dropped on the Week, which says so in
 * `via`.
 */
export async function movePlan(from: string, data: FormData) {
  const was = String(data.get("was"));
  const [, to, toWas] = TARGET.exec(String(data.get("to"))) ?? [];
  // The bound date comes back from the browser too.
  if (typeof from !== "string" || !isPlanDay(from) || !to || !isPlanDay(to)) {
    redirect("/plan", RedirectType.replace);
  }
  if (!WAS.test(was) || !WAS.test(toWas)) {
    redirect("/plan", RedirectType.replace);
  }

  const result = moveNight(
    getDb(),
    { date: from, was },
    { date: to, was: toWas },
    today(),
  );
  revalidatePath("/plan", "layout");
  // `at` makes each one a new address, so its message takes focus again.
  const at = Date.now();
  if (result === "saved") {
    redirect(
      `/plan?week=${to}&saved=${to}&from=${from}&at=${at}`,
      RedirectType.replace,
    );
  }
  const back =
    data.get("via") === "week" ? `/plan?week=${from}&` : `/plan/${from}?`;
  redirect(`${back}did=move-${result}&at=${at}`, RedirectType.replace);
}

// Locks and badges are for nights still to come, and not yet recorded.
function canMark(date: string) {
  return date >= today() && !getNight(getDb(), date)?.actualKind;
}

/** Back to the night, saying what was done. */
function marked(date: string, did: "lock" | "special"): never {
  revalidatePath("/plan", "layout");
  redirect(`/plan/${date}?did=${did}&at=${Date.now()}`, RedirectType.replace);
}

/** Locks or unlocks. It sends what's wanted, so a double tap is fine. */
export async function lockNight(date: string, data: FormData) {
  const locked = data.get("locked");
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  if (locked !== "yes" && locked !== "no") {
    redirect("/plan", RedirectType.replace);
  }
  // A past or recorded night's page says why on its own.
  if (!canMark(date)) redirect(`/plan/${date}`, RedirectType.replace);

  setLocked(getDb(), date, locked === "yes");
  marked(date, "lock");
}

/** Marks a special night. An empty badge takes it off. */
export async function markNight(date: string, data: FormData) {
  const badge = data.get("badge");
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  if (typeof badge !== "string" || (badge !== "" && !isBadge(badge))) {
    redirect("/plan", RedirectType.replace);
  }
  if (!canMark(date)) redirect(`/plan/${date}`, RedirectType.replace);

  setBadge(getDb(), date, badge || null);
  marked(date, "special");
}
