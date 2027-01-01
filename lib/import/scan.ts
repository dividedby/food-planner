// One pass over a page: the text of its JSON-LD scripts, and its microdata
// recipes as objects of the same shape. The page is untrusted, so the parser is
// stopped at a limit on anything that could cost much time or memory.

import { Parser } from "htmlparser2";

export type Node = Record<string, unknown>;

export type Scanned = {
  scripts: string[];
  /** `whole` is false when some of the recipe was never read */
  recipes: { node: Node; whole: boolean }[];
  /** Some of the page was skipped */
  cut: boolean;
};

// All far past a real page. The parser's work grows with depth, and an object
// is built for each tag's attributes.
const MAX_DEPTH = 500;
const MAX_TAGS = 200_000;
const MAX_TAG_ATTRIBUTES = 500;
const MAX_ATTRIBUTES = 150_000;
const MAX_CLOSING_TAGS = 100_000;
const MAX_SCRIPT = 2_000_000;
// For what's kept from microdata.
const MAX_TEXT = 300_000;
const MAX_VALUES = 5000;
const MAX_RECIPES = 100;

// A line ends at these, as it does in an HTML string.
const BREAKS = new Set(["br", "dt", "li", "p", "tr"]);
const SINGLE = new Set(
  "name recipeYield yield prepTime cookTime totalTime isAccessibleForFree".split(
    " ",
  ),
);

/** The text being gathered from one element. */
type Text = {
  /** Its finished lines */
  text: string;
  /** The line being written, kept apart so reading it costs only its length */
  last: string;
  /** Hidden `content` waiting for the end of its line */
  extra: string[];
};

type Recipe = {
  node: Record<string, string[]>;
  whole: boolean;
  /** How many properties and items we're inside */
  nested: number;
  ingredient?: Text;
  step?: Text;
};

const escape = (text: string) =>
  text.replace(/\s+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;");

const words = (text: string) =>
  text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Adds to the last line any waiting `content` that says more than it does. A
 * blank line keeps it waiting for text, unless the line's own element is ending
 * (`closing`). Each line is read once, which keeps the scan linear.
 */
function addExtra(into: Text, closing: boolean) {
  if (!into.extra.length) return;
  const shown = new Set(words(into.last));
  if (!closing && !shown.size) return;
  for (const one of into.extra) {
    if (words(one).some((word) => !shown.has(word))) {
      into.last += `\u0001${escape(one)}`;
    }
  }
  into.extra = [];
}

function endLine(into: Text, closing: boolean) {
  addExtra(into, closing);
  into.text += `${into.last}\n`;
  into.last = "";
}

/** Where to stop reading a page with too many closing tags, stray or not. */
function lastClosingTag(html: string) {
  let at = -1;
  for (let count = 0; count <= MAX_CLOSING_TAGS; count++) {
    at = html.indexOf("</", at + 1);
    if (at < 0) break;
  }
  return at;
}

export function scan(html: string): Scanned {
  const scripts: string[] = [];
  const recipes: Recipe[] = [];
  const end = lastClosingTag(html);
  let cut = end >= 0;

  const open: Recipe[] = [];
  const texts = new Set<Text>();
  // What to do as each open element closes.
  const closers: (() => void)[][] = [];
  let tags = 0;
  let attributes = 0;
  let onTag = 0;
  let collected = 0;
  let values = 0;
  let script: string[] | null = null;
  let scriptLength = 0;
  let hidden = 0;

  const stop = () => {
    throw new Error("past a limit");
  };
  /** `closing` is for a line break that ends an element's own line. */
  const write = (piece: string, closing = false) => {
    for (const text of texts) {
      if ((collected += piece.length) > MAX_TEXT) stop();
      if (piece === "\n") endLine(text, closing);
      else text.last += piece;
    }
  };
  /** Gathers an element's text, and hands it over when the element closes. */
  const gather = (closer: (() => void)[], done: (text: Text) => void) => {
    if (++values > MAX_VALUES) stop();
    const text: Text = { text: "", last: "", extra: [] };
    texts.add(text);
    closer.push(() => {
      texts.delete(text);
      addExtra(text, true);
      text.text += text.last;
      done(text);
    });
    return text;
  };

  const readProperties = (
    recipe: Recipe,
    attribs: Record<string, string>,
    closer: (() => void)[],
  ) => {
    const add = (name: string, value: string) =>
      (recipe.node[name] ??= []).push(value);
    const props = (attribs.itemprop ?? "").slice(0, 200).split(/\s+/);
    const says = /\b(?:position|url|image)\b/.test(props.join(" "))
      ? undefined
      : attribs.content;
    const item = props.includes("itemListElement");

    /**
     * A list's text is gathered from its outermost mark, so nothing inside it
     * is lost. A mark or a list item inside that one is a line of its own.
     */
    const list = (
      key: "ingredient" | "step",
      name: string,
      marked: boolean,
    ) => {
      const outer = recipe[key];
      const inside = outer !== undefined && texts.has(outer);
      if (!inside && !marked) return;
      const text = inside
        ? outer
        : gather(closer, (all) => add(name, all.text));
      recipe[key] = text;
      const line = inside && (marked || item);
      const edge = () => {
        if (++collected > MAX_TEXT) stop();
        endLine(text, true);
      };
      if (line) {
        edge();
        closer.push(edge);
      }
      if (!says) return;
      if ((collected += says.length) > MAX_TEXT) stop();
      text.extra.push(says);
    };
    list(
      "ingredient",
      "recipeIngredient",
      props.includes("recipeIngredient") || props.includes("ingredients"),
    );
    list("step", "recipeInstructions", props.includes("recipeInstructions"));
    for (const prop of new Set(props)) {
      // A name inside an ingredient, author or review isn't the title.
      if (SINGLE.has(prop) && !(prop === "name" && recipe.nested)) {
        gather(closer, ({ text }) =>
          add(prop, attribs.content ?? attribs.datetime ?? text),
        );
      }
    }
    if (attribs.itemprop !== undefined || "itemscope" in attribs) {
      recipe.nested++;
      closer.push(() => recipe.nested--);
    }
  };

  const parser = new Parser({
    onopentagname() {
      onTag = 0;
    },
    onattribute() {
      if (++onTag > MAX_TAG_ATTRIBUTES || ++attributes > MAX_ATTRIBUTES) {
        stop();
      }
    },
    onopentag(name, attribs) {
      if (++tags > MAX_TAGS || closers.length >= MAX_DEPTH) stop();
      const closer: (() => void)[] = [];
      closers.push(closer);
      // A paragraph or a <br> can be inside a line's element; a row can't.
      write(BREAKS.has(name) ? "\n" : "\u0001", name !== "p" && name !== "br");

      if (name === "script" || name === "style") {
        const type = (attribs.type ?? "").trim().toLowerCase();
        if (type.startsWith("application/ld+json")) {
          script = [];
          closer.push(() => {
            if (script) scripts.push(script.join(""));
            script = null;
          });
        } else {
          hidden++;
          closer.push(() => hidden--);
        }
      }
      const recipe = open.at(-1);
      if (recipe) readProperties(recipe, attribs, closer);
      if (
        "itemscope" in attribs &&
        /(?:^|[/\s])Recipe(?:\s|$)/.test(attribs.itemtype ?? "")
      ) {
        if (recipes.length >= MAX_RECIPES) stop();
        const next: Recipe = { node: {}, whole: false, nested: 0 };
        recipes.push(next);
        open.push(next);
        closer.push(() => {
          next.whole = !cut;
          open.pop();
        });
      }
    },
    ontext(data) {
      if (script) {
        scriptLength += data.length;
        if (scriptLength <= MAX_SCRIPT) script.push(data);
        else {
          script = null;
          cut = true;
        }
      } else if (texts.size && !hidden) {
        // Checked before copying, as one run of text can be the whole page.
        if (data.length > MAX_TEXT) stop();
        write(escape(data));
      }
    },
    onclosetag(name) {
      closers.pop()?.forEach((close) => close());
      write(BREAKS.has(name) && name !== "dt" ? "\n" : "\u0001", name !== "br");
    },
  });

  try {
    parser.end(end < 0 ? html : html.slice(0, end));
  } catch {
    // Past a limit, or something the parser can't take: keep what was read.
    cut = true;
  }
  return { scripts, recipes, cut };
}
