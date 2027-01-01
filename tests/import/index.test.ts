// A pasted link to what the form holds, with a made-up fetch.

import { describe, expect, it, vi } from "vitest";
import type { FetchFailure, fetchPage, Page } from "@/lib/import/fetch";
import { findLink, importLink, type Imported } from "@/lib/import";

const LINK = "https://moonkitchen.example/soup";
const nothingSaved = () => undefined;

const answer = (page: Page) => vi.fn<typeof fetchPage>(async () => page);
const pageOf = (recipe: object, finalUrl = LINK) =>
  answer({
    ok: true,
    html: `<script type="application/ld+json">${JSON.stringify({
      "@type": "Recipe",
      ...recipe,
    })}</script>`,
    finalUrl,
  });

async function read(
  fetch: typeof fetchPage,
  link = LINK,
): Promise<Extract<Imported, { ok: true }>> {
  const found = await importLink(link, nothingSaved, fetch);
  if (!found.ok) throw new Error(found.problem);
  return found;
}

const SOUP = {
  name: "Moon Soup",
  recipeYield: "4-6 servings",
  prepTime: "PT10M",
  totalTime: "PT40M",
  recipeIngredient: ["2 cups moon water", "1 comet lime"],
  recipeInstructions: ["Boil the water.", "Add the lime."],
};

describe("findLink", () => {
  it.each([
    [LINK, LINK],
    [`Moon soup! ${LINK}. So good`, LINK],
    [`(${LINK})`, LINK],
    [`(see [${LINK}]).`, LINK],
    [LINK + ")".repeat(9000), LINK],
    [`${LINK}_(stew)`, `${LINK}_(stew)`],
    ["HTTP://MoonKitchen.example/Soup", "http://moonkitchen.example/Soup"],
    ["moonkitchen.example/soup", LINK],
    ["try www.moonkitchen.example.", "https://www.moonkitchen.example/"],
    [`moonkitchen.example then ${LINK}`, LINK],
  ])("finds the address in %j", (text, link) => {
    expect(findLink(text)).toBe(link);
  });

  it.each([
    "",
    "moon soup",
    "2.5 cups",
    "cook@moonkitchen.example",
    "ftp://moonkitchen.example/soup",
    "http://[",
  ])("finds none in %j", (text) => {
    expect(findLink(text)).toBeUndefined();
  });
});

describe("a page with a recipe", () => {
  it("fills the fields, with notes on what to check", async () => {
    const found = await read(pageOf(SOUP));

    expect(found).toEqual({
      ok: true,
      view: "check",
      values: {
        sourceKind: "website",
        sourceName: "moonkitchen.example",
        url: LINK,
        title: "Moon Soup",
        servings: "4",
        handsOnMinutes: "10",
        totalMinutes: "40",
        ingredients: "2 cups moon water\n1 comet lime",
        steps: "Boil the water.\nAdd the lime.",
      },
      notice: undefined,
      hints: {
        servings: "The page says “4-6 servings”.",
        handsOnMinutes:
          "This is the page’s prep time. Change it if yours differs.",
      },
    });
  });

  it("names a trusted site", async () => {
    const url = "https://recipetineats.com/moon-soup";

    const { values } = await read(pageOf(SOUP, url), url);

    expect(values.sourceName).toBe("RecipeTin Eats");
  });

  it("says what's missing or too long", async () => {
    const found = await read(
      pageOf({ recipeIngredient: ["x".repeat(600_000)] }),
    );

    expect(found.view).toBe("check");
    expect(found.notice?.text).toMatch(/only got part/);
    expect(found.hints).toMatchObject({
      title: "Not on the page.",
      servings: "Not on the page.",
      totalMinutes: "Not on the page.",
      ingredients: "That list was too long to read. Paste it here.",
      steps: "Not on the page.",
    });
  });
});

describe("a link that can't be read", () => {
  const fallback = (title: string, url = LINK) => ({
    sourceKind: "website",
    sourceName: "",
    url,
    title,
  });

  it.each<[FetchFailure, RegExp, boolean]>([
    ["not-allowed", /can’t open that kind/, false],
    ["refused", /won’t let us/, false],
    ["paid", /paying readers/, false],
    ["gone", /no page at that link/, false],
    ["timeout", /didn’t answer/, true],
    ["unreachable", /didn’t answer/, true],
    ["busy", /didn’t answer/, true],
    ["redirects", /couldn’t read that page/, false],
    ["too-big", /couldn’t read that page/, false],
    ["not-a-page", /couldn’t read that page/, false],
    ["skipped", /Delish/, false],
  ])("keeps the link when it's %s", async (reason, says, retry) => {
    const found = await read(answer({ ok: false, reason }));

    expect(found.view).toBe("typed");
    expect(found.values).toEqual(fallback(""));
    expect(found.notice?.text).toMatch(says);
    expect(Boolean(found.notice?.retry)).toBe(retry);
  });

  it("keeps the title when the page has no recipe", async () => {
    const found = await read(pageOf({ name: "Moon Soup" }));

    expect(found.values).toEqual(fallback("Moon Soup"));
    expect(found.notice?.text).toMatch(/couldn’t find a recipe/);
  });

  it("takes only the title of a paid page", async () => {
    const found = await read(pageOf({ ...SOUP, isAccessibleForFree: false }));

    expect(found.values).toEqual(fallback("Moon Soup"));
    expect(found.notice?.text).toMatch(/paying readers/);
  });

  it.each([
    "https://www.delish.com/moon-soup",
    "delish.com/moon-soup",
    "https://WWW.DELISH.COM./moon-soup",
  ])("never fetches %s", async (link) => {
    const fetch = pageOf(SOUP);

    const found = await read(fetch, link);

    expect(fetch).not.toHaveBeenCalled();
    expect(found.values.sourceName).toBe("Delish");
    expect(found.notice?.text).toMatch(/Delish/);
  });

  it("has the fetcher skip Delish on any hop", async () => {
    const fetch = pageOf(SOUP);

    await read(fetch);

    const { skip } = fetch.mock.calls[0][1]!;
    expect(
      ["delish.com", "go.delish.com", "notdelish.com.example"].map(skip!),
    ).toEqual([true, true, false]);
  });
});
