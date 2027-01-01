import type { StickerId } from "../stickers";

/** How a recipe is cooked. Each one is also the id of its sticker. */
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

export type Category = keyof typeof CATEGORIES;

export const isCategory = (value: string): value is Category =>
  Object.hasOwn(CATEGORIES, value);

export const categoryLabel = (value?: string) =>
  value && isCategory(value) ? CATEGORIES[value] : value;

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
  servings: 100,
  minutes: 7 * 24 * 60,
  ingredients: { lines: 200, length: 500 },
  steps: { lines: 100, length: 2000 },
  note: 1000,
};
/** What the Change it page offers, one at a time. */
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

/** The Change it form's fields, in the order they're on the page. */
export const CHANGE_VALUES = ["line", "text", "value", "note", "verdict"];

export const VERDICTS = { keep: "Keep it", "not-again": "Not again" } as const;
export type Verdict = keyof typeof VERDICTS;

export const isVerdict = (value: string): value is Verdict =>
  Object.hasOwn(VERDICTS, value);

/** The sticker choice on Edit details that leaves it alone. */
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
