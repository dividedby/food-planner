"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { isBadge } from "@/lib/badges";
import { getDb } from "@/lib/db/client";
import {
  getLeft,
  offering,
  offerLeft,
  saveLeft,
  type LeftAnswer,
} from "@/lib/db/left";
import {
  answerDisplaced,
  changePlan,
  getNight,
  leftOut,
  moveNight,
  picksFit,
  PLAN_WAS,
  planWas,
  recordedWas,
  recordNight,
  saveAnswers,
  setBadge,
  setLocked,
  undoRecord,
  type PlanChoice,
  type RecordChoice,
} from "@/lib/db/nights";
import { frozenDayProblem, isQuantity, isUnit } from "@/lib/kitchen/freezer";
import { LEVELS } from "@/lib/kitchen/items";
import { RATINGS } from "@/lib/rating";
import { MAX } from "@/lib/recipes/categories";
import { visible, whole, type FormState } from "@/lib/recipes/form";
import { getRecipe, simpleWas } from "@/lib/db/recipes";
import { isEating } from "@/lib/recipes/simple";
import { sendOnce } from "@/lib/send-once";
import { today } from "@/lib/today";
import { addDays, isPlanDay } from "@/lib/week";
import { readWas, readWasFrozen } from "../kitchen/was";
import { asks, EASE } from "./said";

// A night's plan is on these pages.
function revalidatePlan() {
  revalidatePath("/plan", "layout");
  revalidatePath("/list");
}

// A line's id, as a simple meal's tick sends it.
const LINE = /^i\d{1,9}$/;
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
  if (!PLAN_WAS.test(was) || !choice) {
    redirect("/plan", RedirectType.replace);
  }

  const result = changePlan(getDb(), date, was, choice, today());
  revalidatePlan();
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
  if (!PLAN_WAS.test(was) || !PLAN_WAS.test(toWas)) {
    redirect("/plan", RedirectType.replace);
  }

  const result = moveNight(
    getDb(),
    { date: from, was },
    { date: to, was: toWas },
    today(),
  );
  revalidatePlan();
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
  revalidatePlan();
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

// What shows nights and their ratings.
function revalidateNights() {
  revalidatePlan();
  revalidatePath("/recipes", "layout");
}

/** Back to the night, saying what came of it. */
function toNight(date: string, did: string): never {
  redirect(`/plan/${date}?did=${did}&at=${Date.now()}`, RedirectType.replace);
}

function readRecipe(
  value: unknown,
): Extract<RecordChoice, { kind: "recipe" }> | undefined {
  const found = RECIPE.exec(String(value));
  if (!found) return;
  const [, recipeId, made] = found.map(Number);
  return { kind: "recipe", recipeId, made };
}

/** "Made it" sends `made`, and a recipe's row under something else `recipe`. */
function readRecord(data: FormData): RecordChoice | undefined {
  const recipe = data.get("made") ?? data.get("recipe");
  if (recipe !== null) return readRecipe(recipe);
  const kind = data.get("kind");
  if (kind === "ate-out" || kind === "leftovers") return { kind };
  if (kind !== "something-else") return;
  // Tidied as a recipe's title is.
  const typed = String(data.get("title") ?? "");
  const title = visible(typed.replace(/\s+/g, " "));
  if (title.length > MAX.title) return;
  return { kind, ...(title && { title }) };
}

/** How a night went: the tiles, and "Made something else". */
export async function recordMeal(date: string, data: FormData) {
  const was = String(data.get("was"));
  const choice = readRecord(data);
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  if (!PLAN_WAS.test(was) || !choice) {
    redirect("/plan", RedirectType.replace);
  }

  const fresh = !getNight(getDb(), date)?.actualKind;
  const result = recordNight(getDb(), date, was, choice, today());
  revalidateNights();
  if (result === "saved") {
    if (choice.kind === "recipe") afterCooking(date, fresh);
    toNight(date, "recorded");
  }
  // A night still to come says nothing of how it went.
  if (result === "fixed") redirect(`/plan/${date}`, RedirectType.replace);
  toNight(date, result);
}

/**
 * On from recording one of our recipes: What’s left when there's something to
 * ask, then Rate a meal. `fresh` says the night wasn't recorded before this, and
 * `picked` is the size picked on the recipe.
 */
function afterCooking(date: string, fresh: boolean, picked = ""): never {
  const db = getDb();
  const night = getNight(db, date)!;
  if (fresh) offerLeft(db, night);
  const asked = Object.fromEntries(new URLSearchParams(picked));
  const left = getLeft(db, date, asked, today());
  // Only as the night is recorded: a change noted since is in its meal.
  const out = fresh ? leftOut(db, date).join(",") : "";
  const said = out && `out=${out}`;
  if (left?.rows.length && offering(db, night)) {
    const query = ["new=1", left.picked, said].filter(Boolean).join("&");
    redirect(`/plan/${date}/left?${query}`, RedirectType.replace);
  }
  redirect(`/plan/${date}/rate${said && `?${said}`}`, RedirectType.replace);
}

/**
 * "Cooked it" on a recipe's page. It sends the day the page was shown, so a page
 * left open past midnight still records that evening.
 */
export async function cookTonight(data: FormData) {
  const date = String(data.get("date"));
  const was = String(data.get("was"));
  const choice = readRecipe(data.get("recipe"));
  if (!isPlanDay(date) || !PLAN_WAS.test(was) || !choice) {
    redirect("/recipes", RedirectType.replace);
  }
  const page = `/recipes/${choice.recipeId}`;
  const now = today();
  if (date > now) redirect(page, RedirectType.replace);
  if (date < addDays(now, -1)) {
    redirect(`${page}?did=old&at=${Date.now()}`, RedirectType.replace);
  }

  const fresh = !getNight(getDb(), date)?.actualKind;
  const result = recordNight(getDb(), date, was, choice, now);
  revalidateNights();
  if (result !== "saved") toNight(date, result);
  afterCooking(date, fresh, String(data.get("picked") ?? ""));
}

// The simple meal screens that have saved, to know one of them sent again.
const sentScreens = sendOnce<true>();

/** A number of people as a form sends it, if it is one. */
function readEating(value: string) {
  const number = /^\d{1,2}$/.test(value) ? Number(value) : 0;
  return isEating(number) ? number : undefined;
}

/**
 * The number-and-extras screen of a simple meal: planning it for a night, or
 * recording one that was made. A tap on a number, or "Show", only comes back
 * with the amounts. `show` is which of those was tapped, and without it the
 * button under the screen was.
 */
export async function planSimple(
  date: string,
  mode: "plan" | "record",
  data: FormData,
) {
  const was = String(data.get("was"));
  const choice = readRecipe(data.get("recipe"));
  const extras = data.getAll("extra").map(String);
  // The bound values come back from the browser too.
  if (
    typeof date !== "string" ||
    !isPlanDay(date) ||
    (mode !== "plan" && mode !== "record")
  ) {
    redirect("/plan", RedirectType.replace);
  }
  if (!PLAN_WAS.test(was) || !choice) redirect("/plan", RedirectType.replace);
  if (extras.length > 200 || !extras.every((id) => LINE.test(id))) {
    redirect("/plan", RedirectType.replace);
  }

  const show = data.get("show");
  const other = String(data.get("other") ?? "").trim();
  // What the screen was showing: a number, "skip", or "none" before either.
  const shown = String(data.get("eating") ?? "none");
  const typed = show === null || show === "typed" ? other : "";
  const wanted = typed || (typeof show === "string" && show) || shown;
  const number = readEating(wanted);
  const eating = number ?? null;
  const badNumber = number === undefined && Boolean(typed);
  const screen = (did?: string): never => {
    if (!there) toNight(date, "gone");
    const kept = badNumber || wanted === "typed" ? shown : wanted;
    const query = new URLSearchParams({
      for: readEating(kept) ? kept : kept === "skip" ? "skip" : "none",
    });
    for (const id of extras) query.append("x", id);
    if (mode === "record") query.set("made", "1");
    if (did) {
      query.set("did", did);
      query.set("at", String(Date.now()));
    }
    const path = `/plan/${date}/simple/${choice.recipeId}`;
    redirect(`${path}?${query}`, RedirectType.replace);
  };

  const db = getDb();
  // Nothing below waits, so no edit slips between this check and the write.
  const recipe = getRecipe(db, choice.recipeId);
  const there = recipe?.createdAt.getTime() === choice.made;
  const picks = { eating, extras };
  const meal = String(data.get("meal"));
  const key = sentScreens.key(data, [date, mode, choice, was, meal, picks]);
  // Edited since it was shown, so a line may be in the other box by now.
  if (there && (meal !== simpleWas(recipe) || !picksFit(recipe, picks))) {
    // Unless this is sent again after it saved, and the night still has it.
    const night = getNight(db, date);
    const holds =
      mode === "plan" ? night?.plannedRecipeId : night?.actualRecipeId;
    const again =
      show === null &&
      !badNumber &&
      sentScreens.get(key) &&
      holds === choice.recipeId;
    if (!again) {
      if (recipe.kind !== "simple") toNight(date, "stale");
      screen("meal");
    }
    if (mode === "record") afterCooking(date, false);
    redirect(`/plan?week=${date}&saved=${date}`, RedirectType.replace);
  }
  if (badNumber) screen("number");
  if (show !== null) screen(was === planWas(db, date) ? undefined : "stale");

  if (mode === "plan") {
    const dinner = { ...choice, kind: "dinner" as const, picks };
    const result = changePlan(db, date, was, dinner, today());
    revalidatePlan();
    if (result === "saved") {
      sentScreens.remember(key, true);
      redirect(`/plan?week=${date}&saved=${date}`, RedirectType.replace);
    }
    const did = result === "fixed" ? "" : `?did=${result}`;
    redirect(`/plan/${date}${did}`, RedirectType.replace);
  }

  const fresh = !getNight(db, date)?.actualKind;
  const result = recordNight(db, date, was, { ...choice, picks }, today());
  revalidateNights();
  if (result === "saved") {
    sentScreens.remember(key, true);
    afterCooking(date, fresh);
  }
  if (result === "fixed") redirect(`/plan/${date}`, RedirectType.replace);
  toNight(date, result);
}

/** One row of What’s left as it was sent, if it's all there. */
function readAnswer(data: FormData, id: number): LeftAnswer | undefined {
  const picked = data.get(`row-${id}`);
  if (data.has(`was-${id}`)) {
    const was = readWas(data.get(`was-${id}`));
    const level = LEVELS.find((one) => one === picked);
    return was && level && { id, was, level };
  }
  const frozen = readWasFrozen(data.get(`frozen-${id}`));
  if (
    !frozen ||
    !isQuantity(frozen.quantity) ||
    (frozen.unit !== null && !isUnit(frozen.unit)) ||
    frozenDayProblem(frozen.frozenOn, today())
  ) {
    return;
  }
  if (picked === "used" || picked === "leave") {
    return { id, frozen, left: picked };
  }
  const left = Number(picked);
  return isQuantity(left) ? { id, frozen, left } : undefined;
}

/** "Save" on What’s left. */
export async function saveWhatsLeft(date: string, data: FormData) {
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  const answers = [...data.keys()].flatMap((name) => {
    const found = /^(?:was|frozen)-(\d{1,9})$/.exec(name);
    return found ? [readAnswer(data, Number(found[1]))] : [];
  });
  if (!answers.every((answer) => answer !== undefined)) {
    redirect("/plan", RedirectType.replace);
  }

  const db = getDb();
  const picked = new URLSearchParams(String(data.get("picked") ?? ""));
  const left = getLeft(db, date, Object.fromEntries(picked), today());
  // Undone, recorded as something else, or too long ago by now.
  if (!left || data.get("record") !== recordedWas(left.night)) {
    toNight(date, "stale");
  }
  const { saved, kept, unchecked } = saveLeft(
    db,
    left.night,
    answers,
    { guessed: data.get("guess") === "1" },
    today(),
  );
  revalidateNights();
  revalidatePath("/kitchen", "layout");

  const said = new URLSearchParams(saved ? { kitchen: "updated" } : {});
  for (const name of kept) said.append("kept", name);
  for (const name of unchecked) said.append("unchecked", name);
  // On the way from recording the night, Rate a meal is next.
  if (data.get("new") === "1") {
    const query = said.size ? `?${said}` : "";
    redirect(`/plan/${date}/rate${query}`, RedirectType.replace);
  }
  said.set("at", String(Date.now()));
  redirect(`/plan/${date}?${said}`, RedirectType.replace);
}

/** "Undo it". It sends what was recorded as the page showed it. */
export async function undoNight(date: string, data: FormData) {
  const was = data.get("was");
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  if (typeof was !== "string") redirect("/plan", RedirectType.replace);

  const result = undoRecord(getDb(), date, was, today());
  revalidateNights();
  toNight(date, result === "saved" ? "undone" : result);
}

/** "Make it Friday" sends the night as `to`, and "Drop it" sends `drop`. */
export async function answerDinner(date: string, data: FormData) {
  const was = String(data.get("was"));
  const to = data.get("to");
  const drop = data.get("drop") === "yes";
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  if (!PLAN_WAS.test(was) || drop === (to !== null)) {
    redirect("/plan", RedirectType.replace);
  }
  if (to !== null && (typeof to !== "string" || !isPlanDay(to))) {
    redirect("/plan", RedirectType.replace);
  }

  const result = answerDisplaced(getDb(), date, was, to, today());
  revalidateNights();
  if (result !== "saved") toNight(date, result);
  toNight(date, to === null ? "dropped" : `moved&to=${to}`);
}

/** What Rate a meal showed. It comes back from the browser, so trust none of it. */
function readShown(data: FormData): Record<string, unknown> {
  try {
    return Object(JSON.parse(String(data.get("shown"))));
  } catch {
    // Not what our form sends.
    return {};
  }
}

const FIELDS = ["rating", "ease", "tookMinutes", "notes"] as const;

/**
 * Rate a meal. Only the answers changed on the page are written, so two people
 * rating at once don't undo each other.
 */
export async function saveRating(
  date: string,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  if (typeof date !== "string" || !isPlanDay(date)) {
    redirect("/plan", RedirectType.replace);
  }
  const db = getDb();
  const asked = asks(getNight(db, date));
  const shown = readShown(data);
  /** What's typed or picked, when it isn't what the page showed */
  const changed = (name: (typeof FIELDS)[number]) => {
    const value = data.get(name);
    if (typeof value !== "string") return;
    // A browser sends a note's new lines as CR LF.
    const typed = visible(value.replace(/\r\n?/g, "\n"));
    return typed === shown[name] ? undefined : typed;
  };

  const answers: Parameters<typeof saveAnswers>[3] = {};
  const errors: Record<string, string> = {};
  const rating = changed("rating");
  if (rating !== undefined) {
    if (rating && !Object.hasOwn(RATINGS, rating)) {
      redirect("/plan", RedirectType.replace);
    }
    answers.rating = (rating || null) as keyof typeof RATINGS | null;
  }
  const ease = asked.ease ? changed("ease") : undefined;
  if (ease !== undefined) {
    if (ease && !Object.hasOwn(EASE, ease)) {
      redirect("/plan", RedirectType.replace);
    }
    answers.ease = (ease || null) as keyof typeof EASE | null;
  }
  const took = asked.took ? changed("tookMinutes") : undefined;
  if (took !== undefined) {
    answers.tookMinutes =
      whole(errors, "tookMinutes", took, MAX.minutes) ?? null;
  }
  const notes = changed("notes");
  if (notes !== undefined) {
    if (notes.length > MAX.note) {
      errors.notes = `Keep it to ${MAX.note} characters.`;
    }
    answers.notes = notes || null;
  }

  if (Object.keys(errors).length) {
    const values = Object.fromEntries(
      [...FIELDS, "record"].map((name) => [name, String(data.get(name) ?? "")]),
    );
    // With what the person first saw, which a page sent whole would lose.
    return { errors, values: { ...values, shown: JSON.stringify(shown) } };
  }

  const result = saveAnswers(db, date, String(data.get("record")), answers);
  revalidateNights();
  toNight(date, result === "saved" ? "rated" : result);
}
