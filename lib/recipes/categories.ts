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

/** The sticker choice for "none of these fit". An empty one is "pick for me". */
export const NONE_FIT = "none";

/** The New recipe form's fields, in the order they're on the page. */
export const FIELDS = [
  "sourceKind",
  "sourceName",
  "sourceDetail",
  "url",
  "title",
  "category",
  "servings",
  "handsOnMinutes",
  "totalMinutes",
  "ingredients",
  "steps",
  "sticker",
] as const;
export type Field = (typeof FIELDS)[number];
