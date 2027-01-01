// Reads the recipe forms. Anything can be posted to a server action, so every
// field is checked and capped here.

import type { RecipeDraft, saveRecipe } from "../db/recipes";
import { siteName } from "../import";
import type { ChangeEdit, RecipeBody, sources } from "../db/schema";
import { STICKERS, type StickerId } from "../stickers";
import {
  BUILT_IN,
  categoryIds,
  CHANGE_VALUES,
  FIELDS,
  isChangeKind,
  isVerdict,
  MAKE_FOR,
  MAX,
  NO_SOURCE,
  NONE_FIT,
  OURS,
  SAME_STICKER,
  shownCategories,
  SOURCE_KINDS,
  withCategories,
  type Category,
  type ChangeKind,
  type Verdict,
} from "./categories";
import { MOST } from "./size";
import { suggestSticker } from "./sticker";

export type FormState = {
  errors: Record<string, string>;
  values: Record<string, string>;
  /** The saved recipe that already has this address */
  existingId?: number;
  /** What's wrong when it's no one field */
  message?: string;
  /** Set once the recipe is gone: which one the form was for, as it was sent */
  gone?: string;
};

/** What New recipe answers, whichever of its screens is up */
export type AddState = FormState & {
  /** Paste a link, check what it found, or the whole form */
  view: "start" | "check" | "typed";
  /** Set when a link was just tried, so the message takes focus, not a field */
  read?: boolean;
  /** Set when typing was just chosen, so the first question takes focus */
  asked?: boolean;
  /** What reading the link has to say */
  notice?: { text: string; retry?: boolean };
  /** Notes from the page, by field */
  hints?: Record<string, string>;
  /** The lists too long to read that are still empty, so their note stays */
  tooLong?: ("ingredients" | "steps")[];
  /** The address last tried, while its page hasn't been read */
  tried?: string;
  /** What "Pick for me" would draw */
  suggested?: StickerId;
};

type Source = Pick<typeof sources.$inferSelect, "kind" | "name">;
const isKind = (value: string): value is Source["kind"] =>
  Object.hasOwn(SOURCE_KINDS, value);

type Errors = Record<string, string>;
type Refused = { ok: false; errors: Errors };

function read(data: FormData, name: string) {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

/** What was typed, to give back to the form. */
export function formValues(
  data: FormData,
  names: readonly string[] = FIELDS,
): Record<string, string> {
  return Object.fromEntries(names.map((name) => [name, read(data, name)]));
}

// Spaces, control characters, zero-width and filler characters, and the blank
// Braille pattern.
const UNSEEN = /[\s\p{Cc}\p{Default_Ignorable_Code_Point}\u2800]/gu;

/** Trimmed, and empty when there's nothing in it to see. */
const visible = (value: string) =>
  value.replace(UNSEEN, "") ? value.trim() : "";

const oneLine = (value: string) => visible(value.replace(/[\r\n]+/g, " "));
export const linesOf = (value: string) =>
  value
    .split(/\r\n|\r|\n/)
    .map(visible)
    .filter(Boolean);

function short(
  errors: Errors,
  field: string,
  typed: string,
  max: number,
): string {
  const value = visible(typed.replace(/\s+/g, " "));
  if (value.length > max) errors[field] = `Keep it to ${max} characters.`;
  return value;
}

function whole(errors: Errors, field: string, typed: string, max: number) {
  const value = typed.trim();
  if (!value) return undefined;
  const number = /^\d{1,9}$/.test(value) ? Number(value) : 0;
  if (number < 1 || number > max) {
    errors[field] = `Use a whole number from 1 to ${max}.`;
  }
  return number;
}

function webAddress(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/** The lines of a list, with an error for the field when there's too much. */
export function readList(
  errors: Errors,
  name: "ingredients" | "steps",
  typed: string,
) {
  const lines = linesOf(typed);
  const max = MAX[name];
  if (lines.length > max.lines) {
    errors[name] = `Keep it to ${max.lines} lines.`;
  } else if (lines.some((line) => line.length > max.length)) {
    errors[name] = `Keep each line to ${max.length} characters.`;
  }
  return lines;
}

function readAddress(errors: Errors, typed: string) {
  const address = typed.trim();
  const url = address ? webAddress(address) : null;
  if (address && (!url || url.href.length > MAX.url)) {
    errors.url =
      address.length > MAX.url
        ? `Keep it to ${MAX.url} characters.`
        : "Use a web address that starts with https:// or http://";
  }
  return url?.href;
}

/**
 * Where a typed recipe is from, going by the answer to "Where’s it from?".
 * The other answers' fields are hidden on the form, so they're never read.
 */
function readAnswer(errors: Errors, values: Record<string, string>) {
  const kind = values.sourceKind;
  const name = (field: "bookName" | "personName", missing: string) => {
    const value = short(errors, field, values[field], MAX.sourceName);
    if (!value) errors[field] = missing;
    return value;
  };

  if (!kind || kind === OURS) return {};
  if (kind === "book") {
    const source = {
      kind,
      name: name("bookName", "Add the book’s name, or pick Our own."),
    } as const;
    const detail = short(
      errors,
      "sourceDetail",
      values.sourceDetail,
      MAX.sourceDetail,
    );
    return { source, sourceDetail: detail || undefined };
  }
  if (kind === "person") {
    const missing = "Add their name, or pick Our own.";
    return { source: { kind, name: name("personName", missing) } as const };
  }
  if (kind === "website") {
    const url = readAddress(errors, values.url);
    const name = url && siteName(url);
    if (!name) {
      errors.url ??= "Add the web address, or pick Our own.";
      return {};
    }
    return { source: { kind, name } as const, url };
  }
  errors.sourceKind = "Pick one of these.";
  return {};
}

/** Where it's from, as Edit details and the check screen ask it. */
function readSource(
  errors: Errors,
  values: Record<string, string>,
  usedSources: Source[],
) {
  const kind = values.sourceKind;
  const none = kind === NO_SOURCE;
  if (kind && !none && !isKind(kind)) errors.sourceKind = "Pick one of these.";
  const sourceName = short(
    errors,
    "sourceName",
    values.sourceName,
    MAX.sourceName,
  );
  const sourceDetail = short(
    errors,
    "sourceDetail",
    values.sourceDetail,
    MAX.sourceDetail,
  );

  const url = readAddress(errors, values.url);

  // A website needs no name of its own.
  const name =
    sourceName ||
    (kind === "website" && url
      ? new URL(url).hostname.replace(/^www\./, "")
      : "");
  const known = isKind(kind)
    ? kind
    : (usedSources.find((used) => used.name === name)?.kind ??
      (url ? "website" : undefined));
  if (name && !kind && !known) {
    errors.sourceKind = "Say what kind of source that name is.";
  }
  if (isKind(kind) && !name && !errors.url) {
    errors.sourceName = "Add a name to go with that, or pick No source.";
  }

  return {
    source: name && known && !none ? { kind: known, name } : undefined,
    sourceDetail: sourceDetail || undefined,
    url,
  };
}

/** One a form may pick: known, and not removed. */
const pickable = (id: string, list: Category[]) =>
  shownCategories([id], list).length > 0;

/** The one a select shows for these, if any of them shows. */
const shownMain = (ids: string[], list: Category[]) =>
  shownCategories(ids, list)[0]?.id ?? "";

/**
 * `picked` takes the shown main one's place, and the rest stay, the ones that
 * aren't shown too.
 */
function replaceMain(ids: string[], picked: string, list: Category[]) {
  const shown = shownMain(ids, list);
  return [picked, ...ids.filter((id) => id !== shown)];
}

/** The title and the facts under it. */
function readFacts(
  errors: Errors,
  values: Record<string, string>,
  list: Category[],
) {
  const title = short(errors, "title", values.title, MAX.title);
  if (!title) errors.title = "Give it a title.";

  const category = values.category;
  if (category && !pickable(category, list)) {
    errors.category = "Pick from the list.";
  }

  const number = (name: string, max: number) =>
    whole(errors, name, values[name], max);
  return {
    title,
    category: category || undefined,
    servings: number("servings", MAX.servings),
    handsOnMinutes: number("handsOnMinutes", MAX.minutes),
    totalMinutes: number("totalMinutes", MAX.minutes),
  };
}

function checkSticker(errors: Errors, choice: string, also?: string) {
  if (
    choice &&
    choice !== NONE_FIT &&
    choice !== also &&
    !Object.hasOwn(STICKERS, choice)
  ) {
    errors.sticker = "Pick one of these.";
  }
}

function chooseSticker(
  choice: string,
  title: string,
  ingredients: string[],
  categorySticker?: string,
) {
  const suggested = suggestSticker(title, ingredients, categorySticker);
  const picked =
    choice && choice !== NONE_FIT ? (choice as StickerId) : undefined;
  return {
    sticker: picked ?? suggested.sticker,
    stickerMissing: choice === NONE_FIT || (!picked && suggested.missing),
  };
}

/** The size to make our version for, when it isn't as written. */
function readMakeFor(
  errors: Errors,
  typed: string,
  /** What the recipe makes */
  servings: number | undefined,
) {
  if (!typed) return undefined;
  if (!MAKE_FOR.includes(typed)) {
    errors.makeFor = "Pick one of these.";
    return undefined;
  }
  if (servings === undefined) {
    errors.servings = `Say how many it serves, so Picnic can work out the amounts for ${typed}. Or pick As written.`;
  }
  const size = Number(typed);
  return size === servings ? undefined : size;
}

export function parseRecipeForm(
  data: FormData,
  usedSources: Source[] = [],
  /** The typed form, which asks where it's from before anything else */
  typed = false,
  categories = BUILT_IN,
): { ok: true; recipe: Parameters<typeof saveRecipe>[1] } | Refused {
  const values = formValues(data);
  const errors: Errors = {};

  const { source, sourceDetail, url } = typed
    ? readAnswer(errors, values)
    : readSource(errors, values, usedSources);
  const { title, ...facts } = readFacts(errors, values, categories);
  const makeFor = readMakeFor(errors, values.makeFor, facts.servings);

  const ingredients = readList(errors, "ingredients", values.ingredients);
  const steps = readList(errors, "steps", values.steps);
  checkSticker(errors, values.sticker);

  if (Object.keys(errors).length) return { ok: false, errors };

  return {
    ok: true,
    recipe: {
      title,
      source,
      sourceDetail,
      url,
      ...chooseSticker(
        values.sticker,
        title,
        ingredients,
        shownCategories(categoryIds(facts), categories)[0]?.sticker,
      ),
      original: {
        ...facts,
        ingredients: ingredients.map((text) => ({ text })),
        steps: steps.map((text) => ({ text })),
      },
      ...(makeFor && { makeFor }),
    },
  };
}

/** The Edit details form, for a recipe as it's saved now. */
export function parseDetailsForm(
  data: FormData,
  usedSources: Source[],
  recipe: { title: string; ingredients: string[]; categorySticker?: string },
) {
  const values = formValues(data);
  const errors: Errors = {};
  const { source, sourceDetail, url } = readSource(errors, values, usedSources);
  checkSticker(errors, values.sticker, SAME_STICKER);

  if (Object.keys(errors).length) return { ok: false as const, errors };

  return {
    ok: true as const,
    details: {
      source,
      sourceDetail: sourceDetail ?? null,
      url: url ?? null,
      ...(values.sticker !== SAME_STICKER &&
        chooseSticker(
          values.sticker,
          recipe.title,
          recipe.ingredients,
          recipe.categorySticker,
        )),
    },
  };
}

/** A line on Fix a mistake. A new one has no id yet. */
export type Row = { id: string; text: string };
export type FixDraft = {
  values: Record<string, string>;
  ingredients: Row[];
  steps: Row[];
};

const FACTS = [
  "title",
  "category",
  "servings",
  "handsOnMinutes",
  "totalMinutes",
];

/** What's on the Fix a mistake form. Empty "add a line" boxes are left out. */
export function fixDraft(data: FormData): FixDraft {
  const rows = (name: "ingredient" | "step") => {
    const texts = data.getAll(`${name}Text`);
    return data.getAll(`${name}Id`).flatMap((id, i) => {
      const text = texts[i];
      if (typeof id !== "string" || typeof text !== "string") return [];
      // An emptied line stays in view, so it's clear it will be removed.
      return id
        ? [{ id, text: text.replace(/[\r\n]+/g, " ") }]
        : linesOf(text).map((line) => ({ id, text: line }));
    });
  };
  return {
    values: formValues(data, FACTS),
    ingredients: rows("ingredient"),
    steps: rows("step"),
  };
}

export function parseFixForm(
  draft: FixDraft,
  categories: Category[],
  /** The Original the person was correcting */
  was?: RecipeBody,
):
  { ok: true; correction: { title: string; original: RecipeDraft } } | Refused {
  const errors: Errors = {};
  const { title, ...facts } = readFacts(errors, draft.values, categories);

  // Clearing a line removes it.
  const list = (name: "ingredients" | "steps", field: string) => {
    const max = MAX[name];
    const lines = draft[name].flatMap(({ id, text }, i) => {
      const line = visible(text);
      if (line.length > max.length) {
        errors[`${field}-${i}`] = `Keep it to ${max.length} characters.`;
      }
      return line ? [{ ...(id && { id }), text: line }] : [];
    });
    if (lines.length > max.lines) {
      errors[name] = `Keep it to ${max.lines} lines.`;
    }
    return lines;
  };
  const ingredients = list("ingredients", "ingredient");
  const steps = list("steps", "step");

  if (Object.keys(errors).length) return { ok: false, errors };

  // The select holds one category. Left as it was, every one stays. Another
  // pick replaces the main one, and None takes them all away.
  const ids = categoryIds(was);
  const picked = facts.category ?? "";
  const kept =
    picked === shownMain(ids, categories)
      ? ids
      : picked
        ? replaceMain(ids, picked, categories)
        : [];
  const original = { ...withCategories(facts, kept), ingredients, steps };
  return { ok: true, correction: { title, original } };
}

/** The Change it form: one edit, or a note, and what we thought of it. */
export function parseChangeForm(
  data: FormData,
  categories: Category[],
  /** Our version as it is now */
  current: RecipeBody,
): { ok: true; edit?: ChangeEdit; note?: string; verdict: Verdict } | Refused {
  const what = read(data, "what");
  const values = formValues(data, CHANGE_VALUES);
  const errors: Errors = {};
  if (!isChangeKind(what)) return { ok: false, errors: { what: "Pick one." } };

  const { verdict } = values;
  if (!isVerdict(verdict)) errors.verdict = "Keep it, or not again?";

  const edit =
    what === "note"
      ? undefined
      : what === "category"
        ? readCategory(errors, values.value, categories, current)
        : readEdit(errors, what, { ...values, at: read(data, "at") });
  let note: string | undefined;
  if (what === "note") {
    note = visible(values.note);
    if (!note) errors.note = "Write the note.";
    else if (note.length > MAX.note) {
      errors.note = `Keep it to ${MAX.note} characters.`;
    }
  }

  if (Object.keys(errors).length || !isVerdict(verdict)) {
    return { ok: false, errors };
  }
  return { ok: true, edit, note, verdict };
}

/** The pick as the main one, with our version's others kept. */
function readCategory(
  errors: Errors,
  picked: string,
  list: Category[],
  current: RecipeBody,
): ChangeEdit {
  if (!pickable(picked, list)) errors.value = "Pick from the list.";
  const ids = categoryIds({
    category: picked,
    categories: replaceMain(categoryIds(current), picked, list),
  });
  return {
    op: "set",
    field: "category",
    value: picked,
    ...(ids.length > 1 && { all: ids }),
  };
}

function readEdit(
  errors: Errors,
  what: Exclude<ChangeKind, "note" | "category">,
  values: Record<string, string>,
): ChangeEdit {
  const line = () => {
    if (!values.line) errors.line = "Pick one.";
    return values.line;
  };
  const text = (list: "ingredients" | "steps") => {
    const value = oneLine(values.text);
    const { length } = MAX[list];
    if (!value) errors.text = "Write what it is now.";
    else if (value.length > length) {
      errors.text = `Keep it to ${length} characters.`;
    }
    return value;
  };
  // The size the form said its amounts are for, if it said one.
  const at = () => {
    const size = whole(errors, "at", values.at, MAX.servings);
    return size ? { at: size } : {};
  };
  const set = (value: string | number | undefined, missing: string) => {
    if (!value && !errors.value) errors.value = missing;
    return { op: "set" as const, field: what as "title", value: value! };
  };

  switch (what) {
    case "add-ingredient":
      return { op: what, text: text("ingredients"), ...at() };
    case "replace-ingredient":
      return { op: what, line: line(), text: text("ingredients"), ...at() };
    case "remove-ingredient":
      return { op: what, line: line() };
    case "add-step":
      return { op: what, text: text("steps") };
    case "replace-step":
      return { op: what, step: line(), text: text("steps") };
    case "remove-step":
      return { op: what, step: line() };
    case "title":
      return set(
        short(errors, "value", values.value, MAX.title),
        "Give it a title.",
      );
    case "servings":
      return set(
        whole(errors, "value", values.value, MAX.servings),
        "How many?",
      );
    case "scale": {
      // No more than a recipe's page can be asked to show.
      const servings = whole(errors, "value", values.value, MOST);
      if (!servings && !errors.value) errors.value = "How many?";
      return { op: what, servings: servings! };
    }
    default:
      return set(
        whole(errors, "value", values.value, MAX.minutes),
        "How many minutes?",
      );
  }
}
