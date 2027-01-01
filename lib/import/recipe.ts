// Reads a recipe from a page: its JSON-LD, or failing that its microdata.
// The page is untrusted. Everything returned is plain text, nothing here
// throws, and no ingredient is left out without saying so.

import { Parser } from "htmlparser2";
import { MAX } from "../recipes/categories";
import { addressKey } from "../recipes/url";
import {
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
  /** Lists left empty because the page's was too long to take */
  tooLong: ("ingredients" | "steps")[];
  paid: boolean;
};

type Node = Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** The first of a property's values, when it's a string. */
function first(value: unknown) {
  const one = Array.isArray(value) ? value[0] : value;
  return typeof one === "string" ? one : "";
}

const isRecipeType = (type: unknown) =>
  typeof type === "string" && (type === "Recipe" || type.endsWith("/Recipe"));

// Deeper nesting than any real page: parsing stops here and keeps what it has,
// because the parser's work grows with the square of the depth.
const MAX_DEPTH = 1000;
const MAX_JSON_DEPTH = 20;
const MAX_CHARS = 100_000;

const BLOCKS = new Set("br p li ul ol div tr h1 h2 h3 h4 h5 h6".split(" "));

type Frame = {
  item?: Node;
  recipe?: boolean;
  props?: string[];
  attribute?: string;
  heading?: boolean;
  start: number;
  jsonLd?: boolean;
  skip?: boolean;
};

/** The page's JSON-LD scripts, and its microdata recipes as the same shape. */
function scan(html: string) {
  const scripts: string[] = [];
  const recipes: Node[] = [];

  const frames: Frame[] = [];
  const items: Node[] = [];
  // The text inside a recipe, as bare markup that keeps the block breaks.
  const pieces: string[] = [];
  let inRecipe = 0;
  let captures = 0;
  let skipping = 0;
  let inHeading = false;
  let script: string[] | null = null;
  let heading = "";

  const add = (owner: Node, name: string, value: unknown) => {
    const values = (owner[name] ??= []) as unknown[];
    if (name === "recipeIngredient" || name === "ingredients") {
      // A heading between ingredients marks a group.
      if (heading && !/^\s*ingredients?\s*:?\s*$|\d/i.test(heading)) {
        values.push(`${heading.replace(/[\s:]+$/, "")}:`);
      }
    }
    heading = "";
    values.push(value);
  };

  const close = () => {
    const frame = frames.pop();
    if (!frame) return;
    if (frame.jsonLd && script) {
      scripts.push(script.join(""));
      script = null;
    }
    if (frame.skip) skipping--;
    if (frame.item) items.pop();
    const markup = () => pieces.slice(frame.start).join("");
    if (frame.props) {
      captures--;
      let value: unknown = frame.attribute ?? markup();
      if (frame.item) {
        frame.item["@markup"] = value;
        value = frame.item;
      }
      const owner = items.at(-1);
      if (owner) for (const name of frame.props) add(owner, name, value);
    }
    if (frame.heading) {
      inHeading = false;
      heading = plain(markup(), MAX.title);
    }
    if (frame.recipe) inRecipe--;
  };

  const parser = new Parser({
    onopentag(name, attributes) {
      if (frames.length >= MAX_DEPTH) throw new Error("too deep");
      const frame: Frame = { start: 0 };
      if (name === "script" || name === "style") {
        const type = (attributes.type ?? "").trim().toLowerCase();
        if (type.startsWith("application/ld+json")) {
          frame.jsonLd = true;
          script = [];
        } else {
          frame.skip = true;
          skipping++;
        }
      }
      if (inRecipe && BLOCKS.has(name)) pieces.push(`<${name}>`);
      frame.start = pieces.length;

      const isRecipe =
        "itemscope" in attributes &&
        (attributes.itemtype ?? "").split(/\s+/).some((t) => isRecipeType(t));
      // Real microdata nests a few deep. The cap keeps the copying linear.
      if (inRecipe && attributes.itemprop && captures < 10) {
        const named = attributes.itemprop.split(/\s+/).filter(Boolean);
        frame.props = [...new Set(named)];
        captures++;
        const link = frame.props.some(
          (p) => p === "url" || p === "mainEntityOfPage",
        );
        frame.attribute =
          attributes.content ??
          (link ? attributes.href : undefined) ??
          (name === "time" ? attributes.datetime : undefined) ??
          (name === "data" ? attributes.value : undefined);
      }
      if ("itemscope" in attributes && (inRecipe || isRecipe)) {
        frame.item = Object.create(null) as Node;
        items.push(frame.item);
        if (isRecipe) {
          recipes.push(frame.item);
          frame.recipe = true;
          inRecipe++;
        }
      }
      // One at a time, and never one that's part of a property.
      if (inRecipe && !captures && !inHeading && /^h[2-6]$/.test(name)) {
        frame.heading = inHeading = true;
      }
      frames.push(frame);
    },
    ontext(text) {
      if (script) script.push(text);
      else if (inRecipe && !skipping) {
        pieces.push(
          text
            .replace(/\s+/g, " ")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;"),
        );
      }
    },
    onclosetag(name) {
      close();
      if (inRecipe && BLOCKS.has(name)) pieces.push(`</${name}>`);
    },
  });

  try {
    parser.end(html);
  } catch {
    // Partial results are results.
  }
  while (frames.length) close();
  return { scripts, recipes };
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

type List = { lines: string[]; room: number; over: boolean };

function addLine(list: List, line: string) {
  if (!line || list.over) return;
  list.room -= line.length;
  if (list.room < 0) list.over = true;
  else list.lines.push(line);
}

/** True, and the list marked, when a string is too long to even read. */
function tooLongToRead(list: List, value: string) {
  if (value.length > LONGEST) list.over = true;
  return list.over;
}

/** A group's or a step's name, without its closing colon. */
const label = (value: unknown) =>
  plain(first(value), MAX.title).replace(/[\s:]+$/, "");

function addIngredients(
  value: unknown,
  list: List,
  as: "text" | "list" | "item",
  depth = 0,
) {
  if (list.over || depth > MAX_JSON_DEPTH) return;
  if (typeof value === "string" || typeof value === "number") {
    const text = String(value);
    if (tooLongToRead(list, text)) return;
    for (const line of ingredientLines(text, as)) addLine(list, line);
  } else if (Array.isArray(value)) {
    // A single item, headings aside, is often the whole list.
    const entries = value.filter(
      (one) => typeof one !== "string" || !one.endsWith(":"),
    );
    const each = entries.length === 1 ? "list" : "item";
    for (const one of value) addIngredients(one, list, each, depth + 1);
  } else if (isNode(value)) {
    if (value.item) {
      addIngredients(value.item, list, as, depth + 1);
    } else if (value.itemListElement) {
      const name = label(value.name);
      if (name) addLine(list, `${name}:`);
      addIngredients(value.itemListElement, list, "item", depth + 1);
    } else {
      const amount = [
        value.value ?? value.requiredQuantity,
        value.unitText,
        value.name,
      ]
        .map((part) => (typeof part === "number" ? String(part) : first(part)))
        .filter(Boolean)
        .join(" ");
      const text = value.text ?? (amount || value["@markup"]);
      addIngredients(text, list, as, depth + 1);
    }
  }
}

/** Whether a step's name only says again how its text starts. */
function repeats(text: string, name: string) {
  const start = name.replace(/[.…!:\s]+$/, "").toLowerCase();
  return /^step\s*\d+$|^$/.test(start) || text.toLowerCase().startsWith(start);
}

function addSteps(value: unknown, list: List, depth = 0) {
  if (list.over || depth > MAX_JSON_DEPTH) return;
  if (typeof value === "string") {
    if (tooLongToRead(list, value)) return;
    for (const line of lines(value, "text")) addLine(list, unnumbered(line));
  } else if (Array.isArray(value)) {
    for (const one of value) addSteps(one, list, depth + 1);
  } else if (isNode(value)) {
    const start = list.lines.length;
    let name = "";
    if (value.item) {
      addSteps(value.item, list, depth + 1);
    } else if (value.itemListElement) {
      name = label(value.name);
      addSteps(value.itemListElement, list, depth + 1);
    } else {
      const text = value.text ?? value["@markup"];
      addSteps(text ?? value.name, list, depth + 1);
      const own = text ? unnumbered(label(value.name)) : "";
      if (!repeats(list.lines[start] ?? "", own)) name = own;
    }
    if (name && list.lines.length > start) {
      list.lines[start] = `${name}: ${list.lines[start]}`;
    }
  }
}

function extract(node: Node) {
  const tooLong: ReadRecipe["tooLong"] = [];
  let room = MAX_CHARS;
  const take = (name: "ingredients" | "steps", fill: (list: List) => void) => {
    const list: List = { lines: [], room, over: false };
    fill(list);
    if (list.over) {
      tooLong.push(name);
      return [];
    }
    room = list.room;
    return list.lines;
  };
  const source = node.recipeIngredient ?? node.ingredients;
  const ingredients = take("ingredients", (list) =>
    addIngredients(source, list, "text"),
  );
  const steps = take("steps", (list) =>
    addSteps(node.recipeInstructions, list),
  );

  const prep = minutes(node.prepTime);
  const cook = minutes(node.cookTime);
  const sum = prep && cook ? prep + cook : undefined;
  return {
    title: plain(first(node.name), MAX.title) || undefined,
    ingredients,
    steps,
    ...readYield(node.recipeYield ?? node.yield),
    handsOnMinutes: prep,
    totalMinutes:
      minutes(node.totalTime) ?? (sum && sum <= MAX.minutes ? sum : undefined),
    tooLong,
  };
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

function read(html: string, address?: string): ReadRecipe {
  const { scripts, recipes } = scan(html);
  const nodes: Found[] = [];
  for (const script of scripts) walk(parseJson(script), 0, false, nodes);

  const isRecipe = ({ node }: Found) =>
    [node["@type"]].flat().some(isRecipeType);
  let candidates = nodes.filter(isRecipe);
  if (!candidates.length) {
    candidates = recipes.map((node) => ({ node, main: false }));
  }

  const key =
    address && address.length <= MAX.url ? addressKey(address) : undefined;

  // The page's own, then the fullest. A bare reference comes last.
  let best:
    | { found: Found; recipe: ReturnType<typeof extract>; rank: number[] }
    | undefined;
  for (const found of candidates) {
    const recipe = extract(found.node);
    const size = recipe.ingredients.length + recipe.steps.length;
    const rank = [
      recipe.title || size || recipe.tooLong.length ? 1 : 0,
      ownership(found, key),
      size,
    ];
    const differs = best ? rank.findIndex((n, i) => n !== best!.rank[i]) : 0;
    if (!best || (differs >= 0 && rank[differs] > best.rank[differs])) {
      best = { found, recipe, rank };
    }
  }

  const paid =
    (best ? isLocked(best.found.node) : false) ||
    nodes.some((found) => !isRecipe(found) && isLocked(found.node));
  if (paid || !best) {
    return {
      title: best?.recipe.title,
      ingredients: [],
      steps: [],
      tooLong: [],
      paid,
    };
  }
  return { ...best.recipe, paid };
}

/** `address` is the page's own, to tell its recipe from others it lists. */
export function readRecipe(html: string, address?: string): ReadRecipe {
  try {
    return read(html, address);
  } catch {
    return { ingredients: [], steps: [], tooLong: [], paid: false };
  }
}
