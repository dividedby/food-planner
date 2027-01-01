"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import {
  changeItem,
  getItem,
  isDay,
  listItems,
  removeItem,
  stockItem,
  type Was,
} from "@/lib/db/kitchen";
import { matchFood } from "@/lib/ingredients";
import {
  cleanName,
  identity,
  isPlace,
  LEVELS,
  LONGEST_NAME,
  PLACES,
  type Place,
} from "@/lib/kitchen/items";
import { START, startName } from "@/lib/kitchen/start";
import { formValues, linesOf, type FormState } from "@/lib/recipes/form";
import { today } from "@/lib/today";
import { whatHappened } from "./said";

// Nothing here needs a token: adding restocks, and a repeated save changes
// nothing.

/** To a page that says what happened, in place of this one in the history. */
function go(path: string, query: Record<string, string | number> = {}): never {
  revalidatePath("/kitchen", "layout");
  const said = new URLSearchParams(
    Object.entries(query).map(([name, value]) => [name, String(value)]),
  );
  redirect(said.size ? `${path}?${said}` : path, RedirectType.replace);
}

/** What the form showed, if it came back in one piece. */
function readWas(data: FormData): Was | undefined {
  try {
    const was = JSON.parse(String(data.get("was")));
    const level = LEVELS.find((one) => one === was.level);
    const { place, name, useBy, useBySetByHand } = was;
    if (
      isPlace(place) &&
      level &&
      typeof name === "string" &&
      (useBy === null || typeof useBy === "string") &&
      typeof useBySetByHand === "boolean"
    ) {
      return { place, name, level, useBy, useBySetByHand };
    }
  } catch {
    // Not what any of our forms send.
  }
}

// A bound argument comes back from the browser, so it's checked like any field.
function sent(id: number, data: FormData) {
  const was = readWas(data);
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
  const typed = food.replace(/\s+/g, " ").trim();
  const name = cleanName(typed);
  const errors: Record<string, string> = {};
  if (!name) {
    errors.food =
      linesOf(typed).length && typed.length > LONGEST_NAME
        ? `Keep it to ${LONGEST_NAME} characters.`
        : "Type a food first.";
  }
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
  if (!matchFood(item.name)) {
    message += " Picnic doesn’t know this one yet, so recipes won’t count it.";
  }

  revalidatePath("/kitchen", "layout");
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
