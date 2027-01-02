"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { getDb } from "@/lib/db/client";
import {
  addExtra,
  clearDinner,
  dropFromList,
  listExtras,
  removeExtra,
  undoDrop,
} from "@/lib/db/list";
import { readFood } from "@/lib/kitchen/items";
import { formValues, visible, type FormState } from "@/lib/recipes/form";
import { sendOnce } from "@/lib/send-once";
import { today } from "@/lib/today";
import { isPlanDay } from "@/lib/week";
import { addedWords, ALREADY_ADDED } from "./said";

// A dinner, as `planWas` gives it: the only plan the List drops.
const DINNER = /^dinner \d{1,9} \d{1,15}$/;
const TOKEN = /^[0-9a-f-]{36}$/;
const LONGEST_AMOUNT = 30;

/** The Extra a form added, by what tells it apart from a later one. */
const added = sendOnce<{ id: number; made: number }>();

/** Back to the List, saying what came of it. */
function toList(query: Record<string, string>): never {
  const said = new URLSearchParams({ ...query, at: String(Date.now()) });
  redirect(`/list?${said}`, RedirectType.replace);
}

/** "Drop" on a plate. It sends the night's plan as the page showed it. */
export async function dropFromPlate(date: string, data: FormData) {
  const was = String(data.get("was"));
  // The bound date comes back from the browser too.
  if (typeof date !== "string" || !isPlanDay(date) || !DINNER.test(was)) {
    redirect("/list", RedirectType.replace);
  }
  const { result, token } = dropFromList(getDb(), date, was, today());
  revalidatePath("/list");
  revalidatePath("/plan", "layout");
  if (result !== "saved") toList({ did: result });
  if (!token) redirect("/list", RedirectType.replace);
  toList({ did: "dropped", undo: token });
}

export async function undoDropped(data: FormData) {
  const token = String(data.get("token"));
  if (!TOKEN.test(token)) redirect("/list", RedirectType.replace);
  const result = undoDrop(getDb(), token, today());
  revalidatePath("/list");
  revalidatePath("/plan", "layout");
  if (result === "late") toList({ did: "late" });
  const did = result === "saved" ? "undone" : `not-${result}`;
  toList({ did, undo: token });
}

/** "Clear", on a dinner that has passed. Twice is fine. */
export async function clearPassed(date: string) {
  if (typeof date !== "string" || !isPlanDay(date) || date >= today()) {
    redirect("/list", RedirectType.replace);
  }
  clearDinner(getDb(), date);
  revalidatePath("/list");
  toList({ did: "cleared" });
}

/** What "Add something" answers, with the token for the next one. */
export type ExtraState = FormState & { token?: string };

export async function addSomething(
  _prev: ExtraState,
  data: FormData,
): Promise<ExtraState> {
  const values = formValues(data, ["what", "amount"]);
  const key = added.key(data, values);
  const before = added.get(key);
  const db = getDb();
  let made = before;
  if (!made) {
    const { name, problem } = readFood(values.what);
    const amount = visible(values.amount.replace(/\s+/g, " "));
    const errors: Record<string, string> = {};
    if (problem) errors.what = problem;
    if (amount.length > LONGEST_AMOUNT) {
      errors.amount = `Keep it to ${LONGEST_AMOUNT} characters.`;
    }
    if (!name || Object.keys(errors).length) {
      // Still the token it came with: an earlier one may be spent.
      return { errors, values, token: String(data.get("token")) };
    }
    const now = new Date();
    const id = addExtra(db, { name, ...(amount && { amount }) }, now);
    made = { id, made: now.getTime() };
    added.remember(key, made);
  }

  const row = listExtras(db).find(
    (line) => line.id === made.id && line.createdAt.getTime() === made.made,
  );
  revalidatePath("/list");
  // The form stays open for the next one.
  return {
    errors: {},
    values: {},
    message: row ? addedWords(row.name) : ALREADY_ADDED,
    token: randomUUID(),
  };
}

/** "Remove", under Add something. */
export async function removeFromExtras(id: number, data: FormData) {
  const made = Number(data.get("made"));
  if (Number.isSafeInteger(id) && Number.isSafeInteger(made)) {
    removeExtra(getDb(), id, made);
  }
  revalidatePath("/list");
  redirect(`/list/add?did=removed&at=${Date.now()}`, RedirectType.replace);
}
