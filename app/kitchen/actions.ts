"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { capital } from "@/lib/allergy/choices";
import { noteFroze } from "@/lib/db/check-off";
import { getDb } from "@/lib/db/client";
import {
  changeFrozen,
  changeItem,
  freezeNew,
  freezeSome,
  getFrozen,
  getItem,
  listItems,
  removeItem,
  stockItem,
  // Not a hook, whatever its name says.
  useAllFrozen as takeOut,
} from "@/lib/db/kitchen";
import { isToken } from "@/lib/db/list";
import { matchFood } from "@/lib/ingredients";
import { frozenDayProblem, isUnit, readQuantity } from "@/lib/kitchen/freezer";
import {
  identity,
  isPlace,
  LEVELS,
  PLACES,
  readFood,
  type Place,
} from "@/lib/kitchen/items";
import { START, startName } from "@/lib/kitchen/start";
import { isDay } from "@/lib/kitchen/use-soon";
import { formValues, type FormState } from "@/lib/recipes/form";
import { sendOnce } from "@/lib/send-once";
import { today } from "@/lib/today";
import { ALREADY_FROZEN, frozeWords, whatHappened } from "./said";
import { readWas, readWasFrozen } from "./was";

// Only freezing needs a token, since it adds a row each time. Adding a food
// restocks it, and a repeated save changes nothing. No freezing waits.
const froze = sendOnce<Made>();
const added = sendOnce<Made>();

/** The row a form added. Its id can be another food's when it's sent again. */
type Made = { id: number; name: string };
function stillThere({ id, name }: Made) {
  const row = getFrozen(getDb(), id);
  return row?.name === name ? row : undefined;
}

// The List goes by what's in the kitchen.
function changed() {
  revalidatePath("/kitchen", "layout");
  revalidatePath("/list");
}

/** To a page that says what happened, in place of this one in the history. */
function go(path: string, query: Record<string, string | number> = {}): never {
  changed();
  const said = new URLSearchParams(
    Object.entries(query).map(([name, value]) => [name, String(value)]),
  );
  redirect(said.size ? `${path}?${said}` : path, RedirectType.replace);
}

const UNKNOWN = " Picnic doesn’t know this one yet, so recipes won’t count it.";

// A bound argument comes back from the browser, so it's checked like any field.
function sent(id: number, data: FormData) {
  const was = readWas(data.get("was"));
  if (!was || !Number.isSafeInteger(id) || id < 1) go("/kitchen");
  return was;
}

const itemPage = (id: number) => `/kitchen/item/${id}`;
const placePage = (place: Place) => `/kitchen/${place}`;

/** Have it, Low or Out, on the item's page. */
export async function setLevel(id: number, data: FormData) {
  const was = sent(id, data);
  const level = LEVELS.find((one) => one === data.get("level"));
  if (!level) go("/kitchen");
  const result = changeItem(getDb(), id, was, { level }, today());
  if (result === "gone") go(placePage(was.place), { did: "gone" });
  if (result === "stale") go(itemPage(id), { did: "stale" });
  if (level === "out") go(placePage(was.place), { did: "out", id });
  go(itemPage(id), { did: level });
}

/** "Save" and "No day" under Use by. */
export async function setDay(id: number, data: FormData) {
  const was = sent(id, data);
  const db = getDb();
  const clear = data.get("do") === "clear";
  const useBy = clear ? null : String(data.get("day"));
  // A year far off is a slip of the fingers.
  if (useBy !== null && !(isDay(useBy) && /^(20\d\d|2100)-/.test(useBy))) {
    if (!getItem(db, id)) go(placePage(was.place), { did: "gone" });
    go(itemPage(id), { did: "badday" });
  }
  const result = changeItem(db, id, was, { useBy }, today());
  if (result === "gone") go(placePage(was.place), { did: "gone" });
  go(itemPage(id), { did: result === "stale" ? "stale" : "day" });
}

/** "Got more", in the Run out list. */
export async function gotMore(id: number, data: FormData) {
  const was = sent(id, data);
  const result = changeItem(getDb(), id, was, { level: "have" }, today());
  const did = result === "saved" ? "have" : result;
  go(placePage(was.place), { did, id });
}

export async function remove(id: number, data: FormData) {
  const was = sent(id, data);
  const result = removeItem(getDb(), id, was);
  if (result === "stale") go(itemPage(id), { did: "stale" });
  // Already gone is what was asked for, as when Remove is tapped twice.
  go(placePage(was.place), { did: "removed", id });
}

export async function addFood(
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const values = formValues(data, ["food", "place"]);
  const { food, place } = values;
  const { name, problem } = readFood(food);
  const errors: Record<string, string> = {};
  if (problem) errors.food = problem;
  if (!isPlace(place)) errors.place = "Pick Fridge or Pantry.";
  if (!name || !isPlace(place)) return { errors, values };

  const db = getDb();
  const day = today();
  const { id, had } = db.transaction((tx) => {
    const had = listItems(tx, place).some(
      (item) => item.level !== "out" && identity(item.name) === identity(name),
    );
    return { had, ...stockItem(tx, { place, name }, day) };
  });
  const item = getItem(db, id)!;
  let message = had
    ? `${capital(item.name)} was already in the ${place}. It’s marked as restocked.`
    : whatHappened("have", item, place, day)!;
  if (!matchFood(item.name)) message += UNKNOWN;

  changed();
  return { errors: {}, values: { place }, message };
}

/** "Add these" on Fill your kitchen. */
export async function addStart(data: FormData) {
  const ticked = PLACES.flatMap((place) =>
    START[place]
      .filter((id) => data.getAll(place).includes(id))
      .map((id) => ({ place, name: startName(id) })),
  );
  if (!ticked.length) go("/kitchen/start", { did: "none" });

  const day = today();
  const added = getDb().transaction((tx) => {
    let count = 0;
    for (const { place, name } of ticked) {
      // Sent twice, or added since the page loaded: a Low or a day set by
      // hand stays as it is.
      const had = listItems(tx, place).some(
        (item) =>
          item.level !== "out" && identity(item.name) === identity(name),
      );
      if (had) continue;
      stockItem(tx, { place, name }, day);
      count += 1;
    }
    return count;
  });
  go("/kitchen", { added });
}

/** The amount, unit and day of a freezer form, and what's wrong with them. */
function readFrozen(values: Record<string, string>) {
  const errors: Record<string, string> = {};
  const amount = readQuantity(values.amount);
  if ("problem" in amount) errors.amount = amount.problem;
  const unit = isUnit(values.unit) ? values.unit : null;
  if (values.unit && !unit) errors.unit = "Pick a unit from the list.";
  const problem = frozenDayProblem(values.day, today());
  if (problem) errors.day = problem;
  const quantity = "quantity" in amount ? amount.quantity : 0;
  return { errors, frozen: { quantity, unit, frozenOn: values.day } };
}

const FROZEN = ["amount", "unit", "day"];
const freezePage = (id: number) => `/kitchen/item/${id}/freeze`;

/** "Freeze some", from a Fridge or Pantry item. */
export async function freezeFromShelf(
  id: number,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const was = sent(id, data);
  // Opened from the List, what comes of it is said there, beside the check-off.
  const fromList = data.get("from") === "list";
  const undo = data.get("undo");
  const token = fromList && isToken(undo) ? undo : "";
  const query = { from: "list", ...(token && { undo: token }) };
  const toList: (said: Record<string, string | number>) => never = (said) =>
    go("/list", { ...said, ...(token && { undo: token }) });
  const gone: () => never = () =>
    fromList
      ? toList({ did: "freeze-gone" })
      : go(placePage(was.place), { did: "gone" });

  const values = formValues(data, [...FROZEN, "left"]);
  // Checked first: sent again, the item no longer looks as the form showed it.
  const key = froze.key(data, [id, data.get("was"), values]);
  let made = froze.get(key);
  if (!made) {
    const db = getDb();
    const item = getItem(db, id);
    if (item?.place !== was.place || item.name !== was.name) gone();
    if (item.level === "out") {
      if (fromList) toList({ did: "freeze-out", id });
      go(placePage(was.place), { did: "nofreeze", id });
    }
    const { errors, frozen } = readFrozen(values);
    const left = LEVELS.find((one) => one === values.left);
    if (!left) errors.left = "Pick how much is left.";
    if (!left || Object.keys(errors).length) return { errors, values };

    const result = freezeSome(db, id, was, { ...frozen, left }, today());
    if (result.saved !== "saved") {
      if (result.saved === "stale") {
        go(freezePage(id), { did: "stale", ...(fromList && query) });
      }
      gone();
    }
    made = { id: result.id, name: was.name };
    froze.remember(key, made);
    if (token) noteFroze(db, token, was.name);
  }
  // Remembered even once it's gone, so it isn't frozen a second time.
  if (!stillThere(made)) {
    if (fromList) toList({ did: "froze-before" });
    go("/kitchen/freezer", { did: "already" });
  }
  if (fromList) toList({ did: "froze", id: made.id });
  go("/kitchen/freezer", { did: "froze", id: made.id });
}

/** What "Freeze something" answers, with the token for the next one. */
export type FreezeState = FormState & { token?: string };

export async function freezeSomething(
  _prev: FreezeState,
  data: FormData,
): Promise<FreezeState> {
  const values = formValues(data, ["food", ...FROZEN]);
  const key = added.key(data, values);
  let made = added.get(key);
  if (!made) {
    const { name, problem } = readFood(values.food);
    const { errors, frozen } = readFrozen(values);
    if (problem) errors.food = problem;
    if (!name || Object.keys(errors).length) {
      // Still the token it came with: an earlier one may be spent.
      return { errors, values, token: String(data.get("token")) };
    }
    made = { id: freezeNew(getDb(), { name, ...frozen }, today()), name };
    added.remember(key, made);
  }
  // From the row, whose amount may have changed since it was first sent.
  const row = stillThere(made);
  let message = row ? frozeWords(row) : ALREADY_FROZEN;
  if (row && !matchFood(row.name)) message += UNKNOWN;

  changed();
  // The form stays open, and the same food again is another freezing.
  return { errors: {}, values: {}, message, token: randomUUID() };
}

function sentFrozen(id: number, data: FormData) {
  const was = readWasFrozen(data.get("was"));
  if (!was || !Number.isSafeInteger(id) || id < 1) go("/kitchen/freezer");
  return was;
}

const frozenPage = (id: number) => `/kitchen/freezer/${id}`;

/** "Save" on a frozen food's page. */
export async function saveFrozen(
  id: number,
  _prev: FormState,
  data: FormData,
): Promise<FormState> {
  const was = sentFrozen(id, data);
  const values = formValues(data, FROZEN);
  const db = getDb();
  if (getFrozen(db, id)?.name !== was.name) {
    go("/kitchen/freezer", { did: "gone" });
  }
  const { errors, frozen } = readFrozen(values);
  if (Object.keys(errors).length) return { errors, values };

  const result = changeFrozen(db, id, was, frozen, today());
  if (result === "gone") go("/kitchen/freezer", { did: "gone" });
  go(frozenPage(id), { did: result });
}

export async function usedItAll(id: number, data: FormData) {
  const was = sentFrozen(id, data);
  const db = getDb();
  const result = takeOut(db, id, was);
  if (result === "stale") go(frozenPage(id), { did: "stale" });
  // Already gone is what was asked for, as with Remove. The id may be another
  // food's by now, and then the page is told nothing about it.
  const taken = result === "gone" && getFrozen(db, id);
  go("/kitchen/freezer", taken ? { did: "used" } : { did: "used", id });
}
