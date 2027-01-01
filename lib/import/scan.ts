// One pass over a page: the text of its JSON-LD scripts, and its microdata
// recipes as objects of the same shape. The page is untrusted, so depth, text
// and counts are all capped, and hitting a cap is reported.

import { Parser } from "htmlparser2";
import { covers, dropEnd, plain } from "./text";

export type Node = Record<string, unknown>;

export type Scanned = {
  scripts: string[];
  /** `whole` is false when some of the recipe was skipped */
  recipes: { node: Node; whole: boolean }[];
  /** Some of the page was skipped */
  cut: boolean;
};

// Deeper than any real page. The parser's work grows with the square of the
// depth, so parsing stops here.
const MAX_DEPTH = 1000;
const MAX_SCRIPT = 2_000_000;
// For microdata. A real recipe is far inside these; together they keep what a
// hostile page can make us hold to a few tens of megabytes.
const MAX_TEXT = 300_000;
const MAX_PIECES = 50_000;
const MAX_CAPTURES = 5000;
const MAX_RECIPES = 100;
const MAX_NESTED = 8;

const BLOCKS = new Set("br p li ul ol div tr h1 h2 h3 h4 h5 h6".split(" "));
const WANTED = new Set(
  "name recipeIngredient recipeInstructions recipeYield yield prepTime cookTime totalTime url mainEntityOfPage isAccessibleForFree".split(
    " ",
  ),
);
const LISTS = new Set(["recipeIngredient", "recipeInstructions"]);

type Frame = {
  start: number;
  item?: Node;
  recipe?: { whole: boolean };
  props?: string[];
  /** For list properties: how many values the owner had, and its heading */
  marks?: Map<string, { count: number; heading: string }>;
  attribute?: string;
  li?: boolean;
  heading?: boolean;
  jsonLd?: boolean;
  skip?: boolean;
};

const visible = (value: unknown) =>
  typeof value === "string" ? value : String((value as Node)["@markup"] ?? "");

export function scan(html: string): Scanned {
  const scripts: string[] = [];
  const recipes: Scanned["recipes"] = [];
  let cut = false;
  // Set once microdata hits a cap: nothing after it can be trusted as whole.
  let full = false;
  const stop = () => {
    full = cut = true;
  };

  const frames: Frame[] = [];
  const items: Node[] = [];
  const roots = new WeakSet<Node>();
  // The text inside a property, as bare markup that keeps the block breaks.
  const pieces: string[] = [];
  let text = 0;
  let captures = 0;
  let captured = 0;
  let inRecipe = 0;
  let inItem = 0;
  let skipping = 0;
  let inHeading = false;
  // Where the last span ended, to space apart spans that sit side by side.
  let spanEnd = -1;
  let script: string[] | null = null;
  let scriptLength = 0;
  let heading = "";
  let headingInItem = false;

  const push = (piece: string) => {
    if (full) return;
    if (pieces.length >= MAX_PIECES || text + piece.length > MAX_TEXT) stop();
    else {
      text += piece.length;
      pieces.push(piece);
    }
  };

  const add = (owner: Node, name: string, value: unknown) => {
    const values = (owner[name] ??= []) as unknown[];
    // A heading before an ingredient names its group. One that shares an item
    // with it may be part of it, so it stays an ordinary line.
    if (name === "recipeIngredient" && heading) {
      if (!/^\s*ingredients?\s*:?\s*$/i.test(heading)) {
        values.push(headingInItem ? heading : `${dropEnd(heading, " :")}:`);
      }
    }
    heading = "";
    values.push(value);
  };

  // A list marked as a property, with its items marked too: keep the items,
  // unless the list says more than they do.
  const addList = (
    owner: Node,
    name: string,
    value: unknown,
    mark: { count: number; heading: string },
  ) => {
    const values = (owner[name] ??= []) as unknown[];
    const inner = values.splice(mark.count);
    const counted = name === "recipeIngredient";
    if (inner.length && covers(inner.map(visible), visible(value), counted)) {
      for (const one of inner) values.push(one);
    } else {
      if (inner.length) heading = mark.heading;
      add(owner, name, value);
    }
  };

  const close = () => {
    const frame = frames.pop();
    if (!frame) return;
    if (frame.jsonLd && script) {
      scripts.push(script.join(""));
      script = null;
    }
    if (frame.skip) skipping--;
    if (frame.li) inItem--;
    if (frame.item) items.pop();
    const markup = () => pieces.slice(frame.start).join("");

    if (frame.props) {
      captures--;
      const inside = markup();
      const list = captures > 0 || frame.props.some((p) => LISTS.has(p));
      // In a list it's the visible text that counts; elsewhere, such as a
      // time, the attribute that says it exactly.
      const shown = plain(inside)
        ? frame.li
          ? `<li>${inside}</li>`
          : inside
        : undefined;
      let value: unknown =
        (list ? (shown ?? frame.attribute) : (frame.attribute ?? shown)) ?? "";
      if (frame.item) {
        frame.item["@markup"] = value;
        value = frame.item;
      }
      const owner = items.at(-1);
      if (owner) {
        for (const name of frame.props) {
          const mark = frame.marks?.get(name);
          if (mark) addList(owner, name, value, mark);
          else add(owner, name, value);
        }
      }
    }
    if (frame.heading) {
      inHeading = false;
      heading = plain(markup());
    }
    if (frame.recipe) {
      frame.recipe.whole = !full;
      inRecipe--;
    }
  };

  /** The names to keep of an itemprop, if any. */
  const propsOf = (itemprop: string) => {
    const owner = items.at(-1);
    if (full || (captures ? captures >= MAX_NESTED : !owner)) return;
    if (!captures && !roots.has(owner!)) return;
    if (itemprop.length > 200) {
      stop();
      return;
    }
    const names = itemprop
      .split(/\s+/)
      .map((name) => (name === "ingredients" ? "recipeIngredient" : name))
      .filter((name) => name && (captures || WANTED.has(name)));
    if (!names.length) return;
    if (++captured > MAX_CAPTURES) {
      stop();
      return;
    }
    return [...new Set(names)].slice(0, 5);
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
      if (captures || inHeading) {
        if (BLOCKS.has(name)) push(`<${name}>`);
        // Parts set apart only by their styling are still separate words.
        if (
          "class" in attributes ||
          "itemprop" in attributes ||
          (name === "span" && spanEnd === pieces.length)
        ) {
          push(" ");
        }
      }
      frame.start = pieces.length;

      const isRecipe =
        "itemscope" in attributes &&
        /(?:^|[/\s])Recipe(?:\s|$)/.test(attributes.itemtype ?? "");
      const props = attributes.itemprop && propsOf(attributes.itemprop);
      if (props) {
        frame.props = props;
        captures++;
        const owner = items.at(-1)!;
        frame.marks = new Map(
          props
            .filter((p) => LISTS.has(p))
            .map((p) => {
              const count = (owner[p] as unknown[] | undefined)?.length ?? 0;
              return [p, { count, heading }];
            }),
        );
        const link = props.some((p) => p === "url" || p === "mainEntityOfPage");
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
          if (recipes.length >= MAX_RECIPES) stop();
          else {
            const recipe = { node: frame.item, whole: false };
            recipes.push(recipe);
            roots.add(frame.item);
            frame.recipe = recipe;
            inRecipe++;
          }
        }
      }
      if (name === "li") {
        frame.li = true;
        inItem++;
      }
      if (name === "ul" || name === "ol") headingInItem = false;
      // One at a time, and never one that's part of a property.
      if (inRecipe && !captures && !inHeading && /^h[2-6]$/.test(name)) {
        frame.heading = inHeading = true;
        headingInItem = inItem > 0;
      }
      frames.push(frame);
    },
    ontext(data) {
      if (script) {
        scriptLength += data.length;
        if (scriptLength <= MAX_SCRIPT) script.push(data);
        else {
          script = null;
          cut = true;
        }
      } else if ((captures || inHeading) && !skipping) {
        // Checked before copying, as one run of text can be the whole page.
        if (text + data.length > MAX_TEXT) stop();
        else {
          push(
            data
              .replace(/\s+/g, " ")
              .replace(/&/g, "&amp;")
              .replace(/</g, "&lt;"),
          );
        }
      }
    },
    onclosetag(name) {
      close();
      if ((captures || inHeading) && BLOCKS.has(name)) push(`</${name}>`);
      if (name === "span") spanEnd = pieces.length;
    },
  });

  try {
    parser.end(html);
  } catch {
    // Too deep, or something the parser can't take. Keep what was read.
    stop();
  }
  while (frames.length) close();
  return { scripts, recipes, cut };
}
