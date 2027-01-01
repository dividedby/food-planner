// Reads the New recipe form. Anything can be posted to a server action, so
// every field is checked and capped here.

import type { saveRecipe } from "../db/recipes";
import type { sources } from "../db/schema";
import { STICKERS, type StickerId } from "../stickers";
import {
  FIELDS,
  isCategory,
  NONE_FIT,
  SOURCE_KINDS,
  type Field,
} from "./categories";
import { suggestSticker } from "./sticker";

export type FormState = {
  errors: Record<string, string>;
  values: Record<string, string>;
  /** The saved recipe that already has this address */
  existingId?: number;
};

type Source = Pick<typeof sources.$inferSelect, "kind" | "name">;
const isKind = (value: string): value is Source["kind"] =>
  Object.hasOwn(SOURCE_KINDS, value);

export const MAX = {
  title: 200,
  sourceName: 100,
  sourceDetail: 100,
  url: 2000,
  servings: 100,
  minutes: 7 * 24 * 60,
  ingredients: { lines: 200, length: 500 },
  steps: { lines: 100, length: 2000 },
};

/** What was typed, to give back to the form. */
export function formValues(data: FormData): Record<string, string> {
  return Object.fromEntries(
    FIELDS.map((name) => {
      const value = data.get(name);
      return [name, typeof value === "string" ? value : ""];
    }),
  );
}

function webAddress(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

export function parseRecipeForm(
  data: FormData,
  usedSources: Source[] = [],
):
  | { ok: true; recipe: Parameters<typeof saveRecipe>[1] }
  | { ok: false; errors: Record<string, string> } {
  const values = formValues(data);
  const errors: Record<string, string> = {};

  const short = (name: "title" | "sourceName" | "sourceDetail") => {
    const value = values[name].replace(/\s+/g, " ").trim();
    if (value.length > MAX[name]) {
      errors[name] = `Keep it to ${MAX[name]} characters.`;
    }
    return value;
  };
  const whole = (name: Field, max: number) => {
    const value = values[name].trim();
    if (!value) return undefined;
    const number = /^\d{1,9}$/.test(value) ? Number(value) : 0;
    if (number < 1 || number > max) {
      errors[name] = `Use a whole number from 1 to ${max}.`;
    }
    return number;
  };
  const list = (name: "ingredients" | "steps") => {
    const lines = values[name]
      .split(/\r\n|\r|\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    const max = MAX[name];
    if (lines.length > max.lines) {
      errors[name] = `Keep it to ${max.lines} lines.`;
    } else if (lines.some((line) => line.length > max.length)) {
      errors[name] = `Keep each line to ${max.length} characters.`;
    }
    return lines;
  };

  const title = short("title");
  if (!title) errors.title = "Give it a title.";

  const kind = values.sourceKind;
  if (kind && !isKind(kind)) errors.sourceKind = "Pick one of these.";
  const sourceName = short("sourceName");
  const sourceDetail = short("sourceDetail");

  const address = values.url.trim();
  const url = address ? webAddress(address) : null;
  if (address && (!url || url.href.length > MAX.url)) {
    errors.url =
      address.length > MAX.url
        ? `Keep it to ${MAX.url} characters.`
        : "Use a web address that starts with https:// or http://";
  }

  const category = values.category;
  if (category && !isCategory(category))
    errors.category = "Pick from the list.";
  const servings = whole("servings", MAX.servings);
  const handsOnMinutes = whole("handsOnMinutes", MAX.minutes);
  const totalMinutes = whole("totalMinutes", MAX.minutes);
  const ingredients = list("ingredients");
  const steps = list("steps");

  const choice = values.sticker;
  if (choice && choice !== NONE_FIT && !Object.hasOwn(STICKERS, choice)) {
    errors.sticker = "Pick one of these.";
  }

  if (Object.keys(errors).length) return { ok: false, errors };

  // A website needs no name of its own, and a name needs no kind.
  const name =
    sourceName ||
    (kind === "website" && url ? url.hostname.replace(/^www\./, "") : "");
  const source = name
    ? {
        kind: isKind(kind)
          ? kind
          : (usedSources.find((used) => used.name === name)?.kind ??
            (url ? "website" : "other")),
        name,
      }
    : undefined;

  const suggested = suggestSticker(title, ingredients, category);
  const picked =
    choice && choice !== NONE_FIT ? (choice as StickerId) : undefined;

  return {
    ok: true,
    recipe: {
      title,
      source,
      sourceDetail: sourceDetail || undefined,
      url: url?.href,
      sticker: picked ?? suggested.sticker,
      stickerMissing: choice === NONE_FIT || (!picked && suggested.missing),
      original: {
        category: category || undefined,
        servings,
        handsOnMinutes,
        totalMinutes,
        ingredients: ingredients.map((text) => ({ text })),
        steps: steps.map((text) => ({ text })),
      },
    },
  };
}
