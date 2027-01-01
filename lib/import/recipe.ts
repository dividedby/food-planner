// Reads a recipe from a page: its JSON-LD, or failing that its microdata.
// The page is untrusted. Everything returned is plain text, nothing here
// throws, and a list that can't be read whole is left empty and named in
// `leftOut`, never cut short.

import { parseIngredient } from "../ingredients";
import { MAX } from "../recipes/categories";
import { addressKey } from "../recipes/url";
import { type Node, scan } from "./scan";
import {
  dropEnd,
  LONGEST,
  lines,
  minutes,
  plain,
  readYield,
  unnumbered,
} from "./text";

export type ReadRecipe = {
  title?: string;
  ingredients: string[];
  steps: string[];
  servings?: number;
  yieldText?: string;
  handsOnMinutes?: number;
  totalMinutes?: number;
  /** Lists left empty because they couldn't be read whole */
  leftOut: ("ingredients" | "steps")[];
  paid: boolean;
};

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A list, however it came: an array, JSON-LD's @list, or numbered keys. */
function listOf(value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  if (!isNode(value)) return;
  if (value["@list"] !== undefined) return [value["@list"]].flat();
  const numbered = Object.keys(value).every((key) => /^\d+$/.test(key));
  return numbered ? Object.values(value) : undefined;
}

/** The first of a property's values, when it's a string. */
function first(value: unknown) {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one : "";
}

const isRecipe = (node: Node) =>
  [node["@type"]]
    .flat()
    .some((type) => typeof type === "string" && /(?:^|\/)Recipe$/.test(type));

const MAX_JSON_DEPTH = 20;
// Brackets and commas in all the JSON-LD: a bound on the values it makes.
const MAX_JSON_VALUES = 100_000;
const MAX_CHARS = 100_000;

type List = { lines: string[]; room: number; over: boolean };

function addLine(list: List, line: string) {
  if (!line || list.over) return;
  list.room -= line.length;
  if (list.room < 0) list.over = true;
  else list.lines.push(line);
}

/** True, and the list marked, when there's too much here to read whole. */
function tooMuch(list: List, value: unknown, depth: number) {
  if (
    depth > MAX_JSON_DEPTH ||
    (typeof value === "string" && value.length > LONGEST)
  ) {
    list.over = true;
  }
  return list.over;
}

// Keys that hold nothing of an ingredient's or a step's text.
const META =
  /^(?:@(?!value$)|(?:url|image|video|thumbnailUrl|sameAs|identifier|position|itemListOrder|numberOfItems|author|mainEntityOfPage|timeRequired|duration|prepTime|performTime|totalTime)$)/;
const AMOUNT = [
  "value",
  "amount",
  "quantity",
  "requiredQuantity",
  "unitText",
  "unit",
  "unitCode",
];
const ORDER = [...AMOUNT, "text", "name"];

/** An object as one line: amount, unit and name, then whatever else it says. */
function words(value: unknown, list: List, depth: number): string {
  if (tooMuch(list, value, depth)) return "";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return dropEnd(value.trim(), " :");
  const each = (values: unknown[]) =>
    values.map((one) => words(one, list, depth + 1)).filter(Boolean);
  const items = listOf(value);
  if (items) return each(items).join(" ");
  if (!isNode(value)) return "";

  const { minValue, maxValue, ...node } = value;
  const keys = [
    ...ORDER.filter((key) => key in node),
    ...Object.keys(node).filter((k) => !ORDER.includes(k) && !META.test(k)),
  ];
  let line = each([minValue, maxValue]).join("-");
  let unit = false;
  for (const key of keys) {
    // A unit's code only says again what its text said.
    if (key === "unitCode" && unit) continue;
    const part = words(node[key], list, depth + 1);
    if (!part) continue;
    unit ||= key === "unitText";
    // Past a line or so, say it all rather than read it again to compare.
    const short = line.length < 1000 && part.length < 1000;
    const have = short ? line.toLowerCase() : "";
    const next = short ? part.toLowerCase() : "";
    // A text that starts with the amount already says it.
    if (short && next.startsWith(`${have} `)) line = part;
    else if (
      AMOUNT.includes(key) ||
      !short ||
      !` ${have} `.includes(` ${next} `)
    ) {
      line = line ? `${line} ${part}` : part;
    }
  }
  return line;
}

// A heading tag that sits over a list.
const OVER_LIST =
  /(<\/h[1-6]\s*>)(?=(?:\s|<\/?div(?=[\s/>])[^<>]*>)*<[uo]l[\s>])/gi;
const CHECKBOX = /^(?:[▢□☐▪•◻◽✔✓]\s*)+/u;

/** `alone`: the value is everything, so its headings are group headings. */
function addIngredients(value: unknown, list: List, alone: boolean, depth = 0) {
  if (tooMuch(list, value, depth)) return;
  const items = listOf(value);
  if (items) {
    for (const one of items) {
      addIngredients(one, list, alone && items.length === 1, depth + 1);
    }
  } else if (typeof value === "string" || typeof value === "number") {
    const text = String(value);
    for (const line of lines(alone ? text.replace(OVER_LIST, ":$1") : text)) {
      const shown = line.replace(CHECKBOX, "");
      // A colon alone says nothing.
      if (dropEnd(shown, " :")) addLine(list, shown);
    }
  } else if (isNode(value)) {
    const { item, itemListElement, ...own } = value;
    const line = words(own, list, depth);
    addIngredients(line, list, false, depth + 1);
    addIngredients(itemListElement, list, false, depth + 1);
    addIngredients(item, list, false, depth + 1);
  }
}

/**
 * A line ending ":" is a heading, which isn't something to buy. So a line only
 * stays one when it is short, near the top, and the ingredient reader finds in
 * it no amount, no food it knows and nothing it can't read. "For the chicken:"
 * is still a heading; the allergy check searches headings too.
 */
function guard(line: string, index: number) {
  if (!line.endsWith(":")) return line;
  const name = dropEnd(line, " :");
  if (index >= 500 || name.length > 100) return name;
  const read = parseIngredient(name);
  const heading =
    !/\p{N}/u.test(name) &&
    !read.quantity &&
    !read.size &&
    !read.extra.length &&
    !read.unread.length &&
    !read.foods.some((food) => food.foodId);
  return heading ? `${name}:` : name;
}

/** Whether a step's name only says again how its text starts. */
function repeats(text: string, name: string) {
  const start = dropEnd(name, " .…!:").toLowerCase();
  if (/^(?:step\s*\d+)?$/.test(start)) return true;
  // The same words, not the start of a longer one: "Egg" isn't "Eggplant".
  const head = text.slice(0, start.length + 1).toLowerCase();
  return (
    head.startsWith(start) && !/[\p{L}\p{N}]/u.test(head.slice(start.length))
  );
}

// A line that only numbers the step after it.
const STEP_LABEL = /^step\s*\d+[.:]?$/i;

function addSteps(value: unknown, list: List, depth = 0) {
  if (tooMuch(list, value, depth)) return;
  const items = listOf(value);
  if (items) {
    for (const one of items) addSteps(one, list, depth + 1);
  } else if (typeof value === "string" || typeof value === "number") {
    for (const line of lines(String(value))) {
      if (!STEP_LABEL.test(line)) addLine(list, unnumbered(line));
    }
  } else if (isNode(value)) {
    // A step or a section: its text, then what else it holds, in order.
    const { text, name, ...rest } = value;
    const start = list.lines.length;
    addSteps(text, list, depth + 1);
    for (const [key, child] of Object.entries(rest)) {
      if (!META.test(key)) addSteps(child, list, depth + 1);
    }
    if (list.lines.length === start) return addSteps(name, list, depth + 1);
    const own = unnumbered(dropEnd(plain(words(name, list, depth + 1)), " :"));
    if (!repeats(list.lines[start], own)) {
      // The name takes room like any other text.
      list.room -= own.length + 2;
      if (list.room < 0) list.over = true;
      list.lines[start] = `${own}: ${list.lines[start]}`;
    }
  }
}

function extract(node: Node, whole: boolean) {
  const leftOut: ReadRecipe["leftOut"] = [];
  let room = MAX_CHARS;
  const take = (name: "ingredients" | "steps", fill: (list: List) => void) => {
    const list: List = { lines: [], room, over: !whole };
    if (whole) fill(list);
    if (list.over) {
      leftOut.push(name);
      return [];
    }
    room = list.room;
    return list.lines;
  };
  const ingredients = take("ingredients", (list) => {
    addIngredients(node.recipeIngredient, list, true);
    // The older name, when the newer one holds nothing.
    if (!list.lines.length) addIngredients(node.ingredients, list, true);
  });
  const steps = take("steps", (list) =>
    addSteps(node.recipeInstructions, list),
  );

  const prep = minutes(node.prepTime);
  const cook = minutes(node.cookTime);
  const sum = prep && cook ? prep + cook : undefined;
  const title = plain(first(node.name))
    .slice(0, MAX.title)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trim();
  return {
    title: title || undefined,
    ingredients,
    steps,
    ...readYield(node.recipeYield ?? node.yield),
    handsOnMinutes: prep,
    totalMinutes:
      minutes(node.totalTime) ?? (sum && sum <= MAX.minutes ? sum : undefined),
    leftOut,
  };
}

/** Fixes raw line breaks inside strings, and trailing commas. */
function repair(json: string) {
  let out = "";
  let copied = 0;
  const swap = (at: number, by: string) => {
    out += json.slice(copied, at) + by;
    copied = at + 1;
  };
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const char = json[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
      else if (char < " ") swap(i, char === "\n" ? "\\n" : " ");
    } else if (char === '"') {
      inString = true;
    } else if (char === ",") {
      let next = i + 1;
      while (/\s/.test(json[next] ?? "")) next++;
      if (json[next] === "]" || json[next] === "}") swap(i, "");
    }
  }
  return out + json.slice(copied);
}

const CDATA = /^[\s/*]*<!\[CDATA\[/;

function parseJson(script: string): unknown {
  let text = script;
  const opening = CDATA.exec(script)?.[0];
  if (opening) text = script.slice(opening.length, script.lastIndexOf("]]>"));
  // From its first bracket to its last: comment marks and a ";" fall away.
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  text = text.slice(text.search(/[[{]/), end + 1);
  for (const attempt of [(json: string) => json, repair]) {
    try {
      return JSON.parse(attempt(text));
    } catch {
      // Bad syntax, or nested too deep.
    }
  }
}

/** The nodes a page is made of: lists, @graph and mainEntity. */
function walk(value: unknown, found: Node[], depth = 0) {
  if (depth > MAX_JSON_DEPTH) return;
  const items = listOf(value);
  if (items) {
    for (const one of items) walk(one, found, depth + 1);
  } else if (isNode(value)) {
    found.push(value);
    walk(value["@graph"], found, depth + 1);
    walk(value.mainEntity, found, depth + 1);
  }
}

/** The nodes of every script, and whether one was too big to parse. */
function parseScripts(scripts: string[]) {
  const nodes: Node[] = [];
  let room = MAX_JSON_VALUES;
  let cut = false;
  for (const script of scripts) {
    let values = 0;
    for (let i = 0; i < script.length && values <= room; i++) {
      if (",[{".includes(script[i])) values++;
    }
    if (values > room) cut = true;
    else {
      room -= values;
      walk(parseJson(script), nodes);
    }
  }
  return { nodes, cut };
}

const isLocked = (node: Node) =>
  [node.isAccessibleForFree]
    .flat()
    .some(
      (v) =>
        v === false ||
        (typeof v === "string" && /(?:^|\/)false$/i.test(v.slice(-20).trim())),
    );

type Recipe = ReturnType<typeof extract>;

/** A list too long to take counts as longer than any taken. */
const size = (recipe: Recipe, list: "ingredients" | "steps") =>
  recipe.leftOut.includes(list) ? MAX_CHARS : recipe[list].length;

function read(html: string, address?: string): ReadRecipe {
  const page = scan(html);
  const { nodes, cut: skipped } = parseScripts(page.scripts);
  const key =
    address && address.length <= MAX.url ? addressKey(address) : undefined;
  const isOwn = (node: Node) =>
    [first(node.url), node["@id"]].some(
      (value) =>
        typeof value === "string" &&
        value.length <= MAX.url &&
        /^https?:/i.test(value) &&
        addressKey(value) === key,
    );
  const candidate = (node: Node, whole: boolean) => {
    const recipe = extract(node, whole);
    const ingredients = size(recipe, "ingredients");
    const steps = size(recipe, "steps");
    return { node, recipe, ingredients, steps, own: Number(isOwn(node)) };
  };

  const candidates = nodes
    .filter(isRecipe)
    .map((node) => candidate(node, true));
  // Microdata, when no JSON-LD recipe has anything in it.
  if (!candidates.some((c) => c.ingredients || c.steps)) {
    for (const { node, whole } of page.recipes) {
      candidates.push(candidate(node, whole));
    }
  }
  // The fullest; the page's address only settles a tie.
  const [best] = [...candidates].sort(
    (a, b) =>
      b.ingredients - a.ingredients || b.steps - a.steps || b.own - a.own,
  );

  const locked = candidates.find((c) => c.own && isLocked(c.node));
  const paid =
    !!locked ||
    (!!best && isLocked(best.node)) ||
    nodes.some((node) => !isRecipe(node) && isLocked(node));
  if (paid) {
    const title = (locked ?? best)?.recipe.title;
    return { title, ingredients: [], steps: [], leftOut: [], paid };
  }

  const nothing = { ingredients: [], steps: [], leftOut: [] };
  // Headings are checked in the one recipe taken, so the work has a bound.
  const recipe: Omit<ReadRecipe, "paid"> = best
    ? {
        ...best.recipe,
        ingredients: best.recipe.ingredients.map(guard),
      }
    : nothing;
  // After skipping some of the page, an empty list may only be one not reached.
  const leftOut = (["ingredients", "steps"] as const).filter(
    (list) =>
      recipe.leftOut.includes(list) ||
      ((page.cut || skipped) && !recipe[list].length),
  );
  return { ...recipe, leftOut, paid };
}

/** `address` is the page's own, to tell its recipe from others it lists. */
export function readRecipe(html: string, address?: string): ReadRecipe {
  try {
    return read(html, address);
  } catch {
    // Not a page we can read: say that nothing was taken from it.
    return {
      ingredients: [],
      steps: [],
      leftOut: ["ingredients", "steps"],
      paid: false,
    };
  }
}
