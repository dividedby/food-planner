import type { StickerId } from "../stickers";

/** The built-in ways a recipe is cooked. Each one is also its sticker's id. */
export const CATEGORIES = {
  "one-pan": "One pan",
  "one-pot": "One pot",
  "sheet-pan": "Sheet pan",
  "slow-cooker": "Slow cooker",
  "pressure-cooker": "Pressure cooker",
  "air-fryer": "Air fryer",
  "dutch-oven": "Dutch oven",
  "cast-iron": "Cast iron",
  oven: "Oven",
  stovetop: "Stovetop",
  microwave: "Microwave",
  grill: "Grill",
  smoker: "Smoker",
  wok: "Wok",
  "rice-cooker": "Rice cooker",
} as const satisfies Partial<Record<StickerId, string>>;

/** A category, built in or added (`own-<id>`). */
export type Category = {
  id: string;
  label: string;
  sticker: string;
  removed: boolean;
};

export const BUILT_IN: Category[] = Object.entries(CATEGORIES).map(
  ([id, label]) => ({ id, label, sticker: id, removed: false }),
);

/** The categories as a recipe's data holds them. */
type Categorised = { category?: string; categories?: string[] };

// Built-ins as listed, then added ones by number.
function rank(id: string) {
  const builtIn = BUILT_IN.findIndex((category) => category.id === id);
  if (builtIn >= 0) return builtIn;
  const added = /^own-(\d+)$/.exec(id);
  return added ? BUILT_IN.length + Number(added[1]) : Number.MAX_SAFE_INTEGER;
}

/**
 * Every category of a recipe, main one first, including any that aren't shown.
 * `categories` only counts while it starts with `category`, so a release that
 * changes `category` alone wins.
 */
export function categoryIds(body?: Categorised | null): string[] {
  const { category, categories }: Categorised = body ?? {};
  const stored =
    Array.isArray(categories) && categories[0] === category
      ? categories
      : [category];
  const [main, ...rest] = stored.filter((id): id is string => Boolean(id));
  return main
    ? [...new Set([main, ...rest.sort((a, b) => rank(a) - rank(b))])]
    : [];
}

/** `body` holding these, main first. One or none has no `categories` key. */
export function withCategories<T extends Categorised>(
  body: T,
  ids: string[],
): T {
  const all = categoryIds({ category: ids[0], categories: ids });
  const next: Categorised = { ...body, category: all[0] };
  delete next.categories;
  if (all.length > 1) next.categories = all;
  return next as T;
}

/** The ones to show, main first. Unknown and removed ids are skipped. */
export const shownCategories = (ids: string[], list: Category[]) =>
  ids.flatMap(
    (id) =>
      list.find((category) => category.id === id && !category.removed) ?? [],
  );

export const categoryNames = (ids: string[], list: Category[]) =>
  shownCategories(ids, list)
    .map((category) => category.label)
    .join(", ");

/** What each tickbox under "More categories" is named: this, then its id. */
export const ALSO = "also-";

/** The picker as it holds these: the first shown in `name`, the rest ticked. */
export function pickerValues(
  name: string,
  ids: string[],
  list: Category[],
): Record<string, string> {
  const [main, ...rest] = shownCategories(ids, list);
  return {
    [name]: main?.id ?? "",
    ...Object.fromEntries(rest.map(({ id }) => [ALSO + id, "on"])),
  };
}

export const SOURCE_KINDS = {
  website: { label: "Website link", sticker: "from-a-website" },
  book: { label: "A book", sticker: "from-a-book" },
  person: { label: "A person", sticker: "from-a-person" },
  other: { label: "Another site", sticker: "something-else" },
} as const satisfies Record<string, { label: string; sticker: StickerId }>;

/** The choice that takes a source away, whatever its name field still says. */
export const NO_SOURCE = "none";

/** The typed form's answer for a recipe of ours, which saves no source. */
export const OURS = "ours";

/** What the typed form offers under "Where’s it from?" */
export const ANSWERS = {
  book: { label: "A book", sticker: "from-a-book" },
  person: { label: "A person", sticker: "from-a-person" },
  [OURS]: { label: "Our own", sticker: "rolling-pin" },
  website: { label: "A website", sticker: "from-a-website" },
} as const satisfies Record<string, { label: string; sticker: StickerId }>;

/** The sticker choice for "none of these fit". An empty one is "pick for me". */
export const NONE_FIT = "none";

/** The New recipe form's fields, in the order they're on the page. */
export const FIELDS = [
  "sourceKind",
  "bookName",
  "personName",
  "sourceName",
  "sourceDetail",
  "url",
  "title",
  "category",
  "also",
  "servings",
  "makeFor",
  "handsOnMinutes",
  "totalMinutes",
  "ingredients",
  "steps",
  "sticker",
] as const;
export type Field = (typeof FIELDS)[number];

/** The sizes adding a recipe offers our version, beside as written */
export const MAKE_FOR = ["2", "3", "4"];

/** The longest or largest each field takes. */
export const MAX = {
  title: 200,
  /** Also the most a book's or a person's name takes */
  sourceName: 100,
  sourceDetail: 100,
  url: 2000,
  /** Of one recipe, the main one counted */
  categories: 5,
  servings: 100,
  minutes: 7 * 24 * 60,
  ingredients: { lines: 200, length: 500 },
  steps: { lines: 100, length: 2000 },
  note: 1000,
};
/** What the "Change our version" page offers, one at a time. */
export const CHANGES = {
  "add-ingredient": "Add an ingredient",
  "replace-ingredient": "Swap an ingredient",
  "remove-ingredient": "Leave out an ingredient",
  "add-step": "Add a step",
  "replace-step": "Change a step",
  "remove-step": "Leave out a step",
  title: "Rename it",
  category: "How it’s cooked",
  servings: "Servings the recipe makes",
  scale: "Make it a different size",
  handsOnMinutes: "Hands-on minutes",
  totalMinutes: "Total minutes",
  note: "Just write a note",
} as const;
export type ChangeKind = keyof typeof CHANGES;

export const isChangeKind = (value: string): value is ChangeKind =>
  Object.hasOwn(CHANGES, value);

/** False for a change about the recipe, which no one night's meal has. */
export const isNightChange = (kind: string) =>
  !["title", "category", "servings", "scale"].includes(kind);

/** The "Change our version" form's fields, in the order they're on the page. */
export const CHANGE_VALUES = [
  "line",
  "text",
  "value",
  "also",
  "note",
  "verdict",
];

export const VERDICTS = { keep: "Keep it", "not-again": "Not again" } as const;
export type Verdict = keyof typeof VERDICTS;

export const isVerdict = (value: string): value is Verdict =>
  Object.hasOwn(VERDICTS, value);

/** The sticker choice on "Edit source and sticker" that leaves it alone. */
export const SAME_STICKER = "keep";

export function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} hr`, rest && `${rest} min`]
    .filter(Boolean)
    .join(" ");
}

/** What's said of an amount that can't be worked out */
export const NOT_CHANGED = "Not changed. Check this amount.";
