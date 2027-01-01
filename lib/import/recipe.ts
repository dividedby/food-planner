// Reads a recipe from a page: its JSON-LD, or failing that its microdata.
// The page is untrusted. Everything returned is plain text and nothing here
// throws. No text of an ingredient or step is dropped: a shape we don't know
// becomes one line of all it says, and a list we can't take whole is left empty
// and named in `leftOut`.

import { MAX } from "../recipes/categories";
import { addressKey } from "../recipes/url";
import { type Node, scan } from "./scan";
import {
  covers,
  dropEnd,
  type GivenAs,
  ingredientLines,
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

/** The first of a property's values, when it's a string. */
function first(value: unknown) {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one : "";
}

const isRecipeType = (type: unknown) =>
  typeof type === "string" && (type === "Recipe" || type.endsWith("/Recipe"));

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

/** A group's or a step's name, without its closing colon. */
const label = (value: unknown) => dropEnd(plain(first(value)), " :");

// Keys that hold nothing of an ingredient's or a step's text.
const META =
  /^(?:@(?!value$|list$)|(?:url|image|video|thumbnailUrl|sameAs|identifier|position|itemListOrder|numberOfItems|author|mainEntityOfPage|timeRequired|duration|prepTime|performTime|totalTime)$)/;
const AMOUNTS = [
  "value",
  "minValue",
  "maxValue",
  "amount",
  "quantity",
  "requiredQuantity",
  "unitText",
  "unitCode",
  "unit",
];

/** Every string and number in a value, amounts first. */
function said(value: unknown, into: string[], list: List, depth: number) {
  if (tooMuch(list, value, depth)) return into;
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value).trim();
    if (text) into.push(text);
  } else if (Array.isArray(value)) {
    for (const one of value) said(one, into, list, depth + 1);
  } else if (isNode(value)) {
    const amounts = AMOUNTS.filter((key) => key in value);
    const rest = Object.keys(value).filter(
      (key) => !AMOUNTS.includes(key) && !META.test(key),
    );
    for (const key of [...amounts, ...rest]) {
      said(value[key], into, list, depth + 1);
    }
  }
  return into;
}

/** An ingredient object as one line: amounts, then what it is, then the rest. */
function compose(node: Node, list: List, depth: number) {
  const words = (key: string) => said(node[key], [], list, depth + 1);
  const mainKey = words("text").length ? "text" : "name";
  const main = words(mainKey);
  const others = Object.keys(node).filter(
    (key) => key !== mainKey && !AMOUNTS.includes(key) && !META.test(key),
  );

  // Leaves out what the main text already says: the amount only where the text
  // starts with it, so a number elsewhere doesn't count. Past a line or so,
  // say it all.
  const have = ` ${main.join(" ").toLowerCase()} `;
  const short = have.length < 1000;
  const repeated = (part: string) =>
    short && have.includes(` ${part.toLowerCase()} `);
  const amount = AMOUNTS.flatMap(words);
  const leads = short && have.startsWith(` ${amount.join(" ").toLowerCase()} `);
  return [
    ...(leads ? [] : amount),
    ...main,
    ...others.flatMap(words).filter((part) => !repeated(part)),
  ].join(" ");
}

function addIngredients(value: unknown, list: List, as: GivenAs, depth = 0) {
  if (tooMuch(list, value, depth)) return;
  if (typeof value === "string" || typeof value === "number") {
    for (const line of ingredientLines(String(value), as)) {
      addLine(list, line);
    }
  } else if (Array.isArray(value)) {
    // A single item, headings aside, is often the whole list.
    const entries = value.filter(
      (one) => typeof one !== "string" || !one.endsWith(":"),
    );
    const each = entries.length === 1 ? "only" : "item";
    for (const one of value) addIngredients(one, list, each, depth + 1);
  } else if (isNode(value)) {
    // Microdata: the visible text is the whole of it.
    const markup = value["@markup"];
    if (typeof markup === "string" && plain(markup)) {
      addIngredients(markup, list, as, depth + 1);
    } else if (value["@list"]) {
      addIngredients(value["@list"], list, as, depth + 1);
    } else if (value.itemListElement !== undefined) {
      addGroup(value, list, depth);
    } else if (isNode(value.item) && value.item.itemListElement) {
      addIngredients(value.item, list, as, depth + 1);
    } else {
      addIngredients(compose(value, list, depth), list, "item", depth + 1);
    }
  }
}

/** A named group: its name as a heading over its items. */
function addGroup(node: Node, list: List, depth: number) {
  const { name, itemListElement, ...others } = node;
  const inner: List = { lines: [], room: list.room, over: false };
  addIngredients(itemListElement, inner, "item", depth + 1);
  addLine(list, plain(compose(others, list, depth)));
  const heading = label(name);
  if (!inner.lines.length) addLine(list, heading);
  else if (!/^(?:ingredients?)?$/i.test(heading)) {
    addLine(list, `${heading}:`);
  }
  for (const line of inner.lines) addLine(list, line);
  list.over ||= inner.over;
}

/** Whether a step's name only says again how its text starts. */
function repeats(text: string, name: string) {
  const start = dropEnd(name, " .…!:").toLowerCase();
  if (!start || /^step\s*\d+$/.test(start)) return true;
  const line = text.toLowerCase();
  // A name cut short with "..." may stop part way through a word.
  return (
    line.startsWith(start) &&
    (/(?:…|\.\.\.)$/.test(name) ||
      !/^[\p{L}\p{N}]/u.test(line.slice(start.length, start.length + 2)))
  );
}

const STEP_LABEL = /^step\s*\d+\.?$/i;

function addSteps(value: unknown, list: List, depth = 0) {
  if (tooMuch(list, value, depth)) return;
  if (typeof value === "string" || typeof value === "number") {
    for (const line of lines(String(value))) addLine(list, unnumbered(line));
  } else if (Array.isArray(value)) {
    for (const one of value) addSteps(one, list, depth + 1);
  } else if (isNode(value)) {
    const markup = value["@markup"];
    if (typeof markup !== "string") return addStep(value, list, depth);
    // Microdata: go by its properties, unless the page shows more than they do.
    const read: List = { lines: [], room: list.room, over: false };
    addStep(value, read, depth);
    const shown = lines(markup)
      .map(unnumbered)
      .filter((line) => !STEP_LABEL.test(line));
    const whole = read.over || covers(read.lines, shown.join(" "));
    for (const line of whole ? read.lines : shown) addLine(list, line);
    list.over ||= read.over;
  }
}

/** A step or a section: its own text, then what's under it, in order. */
function addStep(node: Node, list: List, depth: number) {
  const start = list.lines.length;
  addSteps(node.text, list, depth + 1);
  const own = ` ${list.lines.slice(start).join(" ")} `;
  for (const [key, child] of Object.entries(node)) {
    if (key === "text" || key === "name" || META.test(key)) continue;
    // A description often only repeats the text.
    if (typeof child === "string" && own.includes(` ${plain(child)} `)) {
      continue;
    }
    addSteps(child, list, depth + 1);
  }
  if (list.lines.length === start) {
    addSteps(node.name, list, depth + 1);
    return;
  }
  const name = unnumbered(label(node.name));
  if (!repeats(list.lines[start], name)) {
    list.lines[start] = `${name}: ${list.lines[start]}`;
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
    addIngredients(node.recipeIngredient, list, "string");
    // The older name, when the newer one holds nothing.
    if (!list.lines.length) {
      addIngredients(node.ingredients, list, "string");
    }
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

function parseJson(text: string): unknown {
  for (const attempt of [(json: string) => json, repair]) {
    try {
      return JSON.parse(attempt(text.trim()));
    } catch {
      // Bad syntax, or nested too deep.
    }
  }
}

type Found = { node: Node; main: boolean };

/** The nodes a page is made of: arrays, @graph and mainEntity. */
function walk(value: unknown, depth: number, main: boolean, found: Found[]) {
  if (depth > MAX_JSON_DEPTH) return;
  if (Array.isArray(value)) {
    for (const one of value) walk(one, depth + 1, main, found);
  } else if (isNode(value)) {
    found.push({ node: value, main });
    walk(value["@graph"], depth + 1, false, found);
    walk(value.mainEntity, depth + 1, true, found);
  }
}

/** The nodes of every script, and whether one was too big to parse. */
function parseScripts(scripts: string[]) {
  const nodes: Found[] = [];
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
      walk(parseJson(script), 0, false, nodes);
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

/** How sure we are that this is the page's own recipe. */
function ownership({ node, main }: Found, key?: string) {
  const matches = (value: unknown) =>
    typeof value === "string" &&
    value.length <= MAX.url &&
    /^https?:/i.test(value) &&
    addressKey(value) === key;
  if (matches(first(node.url)) || matches(node["@id"])) return 2;
  return main || node.mainEntityOfPage ? 1 : 0;
}

type Candidate = {
  node: Node;
  recipe: ReturnType<typeof extract>;
  /** Has ingredients or steps, then how surely the page's own, then how full */
  rank: [number, number, number];
};

const beats = (a: Candidate, b: Candidate) => {
  const at = a.rank.findIndex((n, i) => n !== b.rank[i]);
  return at >= 0 && a.rank[at] > b.rank[at];
};

function read(html: string, address?: string): ReadRecipe {
  const page = scan(html);
  const { nodes, cut: skipped } = parseScripts(page.scripts);
  const key =
    address && address.length <= MAX.url ? addressKey(address) : undefined;

  const candidate = (found: Found, whole: boolean): Candidate => {
    const recipe = extract(found.node, whole);
    const size = recipe.ingredients.length + recipe.steps.length;
    const content = size || recipe.leftOut.length ? 1 : 0;
    const rank: Candidate["rank"] = [content, ownership(found, key), size];
    return { node: found.node, recipe, rank };
  };
  const isRecipe = ({ node }: Found) =>
    [node["@type"]].flat().some(isRecipeType);

  const candidates = nodes
    .filter(isRecipe)
    .map((found) => candidate(found, true));
  // Microdata, when no JSON-LD recipe has anything in it.
  if (!candidates.some((c) => c.rank[0])) {
    for (const { node, whole } of page.recipes) {
      candidates.push(candidate({ node, main: false }, whole));
    }
  }

  let best: Candidate | undefined;
  // The page's own, even if there's nothing in it.
  let own: Candidate | undefined;
  for (const one of candidates) {
    if (!best || beats(one, best)) best = one;
    if (one.rank[1] > (own?.rank[1] ?? 0)) own = one;
  }

  const locked = [own, best].find((one) => one && isLocked(one.node));
  const paid = !!locked || nodes.some((n) => !isRecipe(n) && isLocked(n.node));
  if (paid) {
    const title = (locked ?? best)?.recipe.title;
    return { title, ingredients: [], steps: [], leftOut: [], paid };
  }

  const nothing = { ingredients: [], steps: [], leftOut: [] };
  const recipe: Omit<ReadRecipe, "paid"> = best?.recipe ?? nothing;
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
