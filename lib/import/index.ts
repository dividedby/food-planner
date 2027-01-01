// A pasted link, read into what the recipe form holds. One page is fetched, and
// nothing is saved here. The wording for each way it can go is here too.

import sites from "../../data/recipe-sites.json";
import { MAX } from "../recipes/categories";
import { fetchPage, type FetchFailure } from "./fetch";
import { readRecipe, type ReadRecipe } from "./recipe";

/** What to say above the form once a link has been tried */
export type Notice = { text: string; retry?: boolean };

export type Imported =
  | { ok: false; problem: "not-a-link" }
  | { ok: false; problem: "saved"; existingId: number }
  | {
      ok: true;
      /** "check" what was found, or the "typed" form when we couldn't read it */
      view: "check" | "typed";
      values: Record<string, string>;
      notice?: Notice;
      /** Notes to put under fields */
      hints: Record<string, string>;
    };

// A share from a phone can put words around the address.
const MAX_PASTE = 10_000;
const ADDRESS = /https?:\/\/[^\s<>"“”]+/i;
const BARE_DOMAIN =
  /^(?:[\p{L}\p{N}][\p{L}\p{N}-]*\.)+\p{L}{2,}(?:[/?#]\S*)?$/u;

/**
 * Without the punctuation of the sentence an address sat in, or brackets it
 * never opened. A loop, as a paste can end in thousands of them.
 */
function trimLink(link: string) {
  // How many more of each bracket are closed than opened
  const extra: Record<string, number> = {
    ")": link.split(")").length - link.split("(").length,
    "]": link.split("]").length - link.split("[").length,
  };
  let end = link.length;
  while (end) {
    const last = link[end - 1];
    if (extra[last] > 0) extra[last]--;
    else if (!".,;:!?'’>".includes(last)) break;
    end--;
  }
  return link.slice(0, end);
}

/** The first web address in the text, or a bare domain with https:// added. */
export function findLink(text: string): string | undefined {
  const pasted = text.slice(0, MAX_PASTE);
  let link = ADDRESS.exec(pasted)?.[0];
  if (link) link = trimLink(link);
  else {
    const domain = pasted
      .split(/\s+/)
      .map((word) => trimLink(word.replace(/^[([<'‘"“]+|["”]+$/g, "")))
      .find((word) => BARE_DOMAIN.test(word));
    if (domain) link = `https://${domain}`;
  }
  return link && URL.canParse(link) ? new URL(link).href : undefined;
}

const withoutWww = (host: string) => host.replace(/^www\./, "");

// Not read until Delish's terms are (ADR 0007).
const isDelish = (hostname: string) => /(?:^|\.)delish\.com\.?$/.test(hostname);

const knownSite = (hostname: string) => {
  const host = withoutWww(hostname.replace(/\.$/, ""));
  return sites.find((site) => withoutWww(new URL(site.url).hostname) === host)
    ?.name;
};

/** The source name we fill in for an address on the typed form */
export const prefilledName = (url: string) =>
  (URL.canParse(url) && knownSite(new URL(url).hostname)) || "";

/** What the typed form holds for a link whose page wasn't read */
export const websiteValues = (url: string, title = "") => ({
  sourceKind: "website",
  sourceName: prefilledName(url),
  url,
  title,
});

export const TOO_LONG = "That list was too long to read. Paste it here.";

const NOT_ALLOWED = "We can’t open that kind of link.";
export const NO_ANSWER: Notice = {
  text: "The site didn’t answer. Try again, or type it in.",
  retry: true,
};
const NOT_A_PAGE = "We couldn’t read that page. Type or paste the recipe here.";
const PAID = "This one is for paying readers. Type or paste it from your copy.";
const DELISH = "We can’t read Delish links yet. Type or paste the recipe here.";
const NO_RECIPE =
  "We couldn’t find a recipe there. It may need a sign-in. Type or paste it here.";
const PARTIAL =
  "We only got part of it. Fill in the rest, or save it as it is.";

const FAILURES: Record<Exclude<FetchFailure, "not-a-link">, Notice> = {
  "not-allowed": { text: NOT_ALLOWED },
  refused: {
    text: "This site won’t let us read that page. Type or paste the recipe here.",
  },
  paid: { text: PAID },
  gone: { text: "There’s no page at that link. Check it and try again." },
  timeout: NO_ANSWER,
  unreachable: NO_ANSWER,
  busy: NO_ANSWER,
  redirects: { text: NOT_A_PAGE },
  "too-big": { text: NOT_A_PAGE },
  "not-a-page": { text: NOT_A_PAGE },
  skipped: { text: DELISH },
};

/** The form for typing it in, with the link kept. */
function typed(url: string, notice: Notice, title = ""): Imported {
  const values = websiteValues(url, title);
  return { ok: true, view: "typed", values, notice, hints: {} };
}

function hintsFor(recipe: ReadRecipe) {
  const missing = "Not on the page.";
  const { servings, yieldText } = recipe;
  const hints: Record<string, string> = {};
  if (!recipe.title) hints.title = missing;
  if (yieldText && yieldText !== String(servings)) {
    hints.servings = `The page says “${yieldText}”.`;
  } else if (!servings) hints.servings = missing;
  hints.handsOnMinutes = recipe.handsOnMinutes
    ? "This is the page’s prep time. Change it if yours differs."
    : missing;
  if (!recipe.totalMinutes) hints.totalMinutes = missing;
  for (const list of ["ingredients", "steps"] as const) {
    if (recipe.leftOut.includes(list)) {
      hints[list] = TOO_LONG;
    } else if (!recipe[list].length) hints[list] = missing;
  }
  return hints;
}

export async function importLink(
  text: string,
  /** The saved recipe that has an address, if one does */
  findSaved: (url: string) => number | undefined,
  fetch: typeof fetchPage = fetchPage,
): Promise<Imported> {
  const link = findLink(text);
  if (!link) return { ok: false, problem: "not-a-link" };
  const saved = (url: string): Imported | undefined => {
    const existingId = findSaved(url);
    return existingId === undefined
      ? undefined
      : { ok: false, problem: "saved", existingId };
  };

  const before = saved(link);
  if (before) return before;
  if (isDelish(new URL(link).hostname)) {
    return typed(link, FAILURES.skipped);
  }

  const page = await fetch(link, { skip: isDelish });
  if (!page.ok) {
    return page.reason === "not-a-link"
      ? { ok: false, problem: "not-a-link" }
      : typed(link, FAILURES[page.reason]);
  }
  const after = saved(page.finalUrl);
  if (after) return after;

  const recipe = readRecipe(page.html, page.finalUrl);
  if (recipe.paid) {
    return typed(page.finalUrl, { text: PAID }, recipe.title);
  }
  const { ingredients, steps, leftOut } = recipe;
  if (!ingredients.length && !steps.length && !leftOut.length) {
    return typed(link, { text: NO_RECIPE }, recipe.title);
  }

  const { hostname } = new URL(page.finalUrl);
  const values = {
    sourceKind: "website",
    sourceName: (knownSite(hostname) ?? withoutWww(hostname)).slice(
      0,
      MAX.sourceName,
    ),
    url: page.finalUrl,
    title: recipe.title ?? "",
    servings: String(recipe.servings ?? ""),
    handsOnMinutes: String(recipe.handsOnMinutes ?? ""),
    totalMinutes: String(recipe.totalMinutes ?? ""),
    ingredients: ingredients.join("\n"),
    steps: steps.join("\n"),
  };
  return {
    ok: true,
    view: "check",
    values,
    notice: ingredients.length && steps.length ? undefined : { text: PARTIAL },
    hints: hintsFor(recipe),
  };
}
