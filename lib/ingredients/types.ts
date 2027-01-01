import type { StickerId } from "../stickers";

export type Unit =
  | "tsp"
  | "tbsp"
  | "cup"
  | "fl-oz"
  | "pint"
  | "quart"
  | "gallon"
  | "ml"
  | "l"
  | "oz"
  | "lb"
  | "g"
  | "kg"
  | "can"
  | "jar"
  | "packet"
  | "package"
  | "bag"
  | "box"
  | "bottle"
  | "stick"
  | "clove"
  | "slice"
  | "head"
  | "bunch"
  | "sprig"
  | "stalk"
  | "pinch"
  | "dash";

/** `min` equals `max` unless the line gives a range. */
export type Amount = { min: number; max: number };

export type Quantity = { amount: Amount; unit: Unit | null };

export type Food = {
  id: string;
  name: string;
  aliases: readonly string[];
  plural?: string;
  sticker: StickerId;
};

/** A `foodId` of null is a food the catalog doesn't know. */
export type FoodRef = { text: string; foodId: string | null };

export type ParsedLine = {
  raw: string;
  foods: FoodRef[];
  join: "single" | "and" | "or";
  quantity: Quantity | null;
  /** "plus 2 tbsp" */
  extra: Quantity[];
  /** "(14.5 oz) can" */
  size: Quantity | null;
  preparation: string[];
  /** Anything not accounted for. */
  unread: string[];
  /** At least one food, every food known, and nothing unread. */
  recognised: boolean;
};
