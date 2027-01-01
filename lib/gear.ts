// The kitchen gear we're asked about and how much we use each piece. Read a
// piece through `gearUse`, so what's assumed before anyone answers is kept here.

import type { gear } from "./db/schema";
import type { StickerId } from "./stickers";

export type GearUse = (typeof gear.$inferSelect)["use"];

/** The answers, as they're offered. */
export const USES: Record<GearUse, string> = {
  "a-lot": "A lot",
  sometimes: "Sometimes",
  "ask-first": "Ask first",
  "dont-have": "Don’t have",
};

/** The pieces, in the order they're asked. Each key is its sticker's id. */
export const GEAR = {
  oven: "Oven",
  stovetop: "Stovetop",
  microwave: "Microwave",
  "toaster-oven": "Toaster oven",
  "slow-cooker": "Slow cooker",
  "pressure-cooker": "Pressure cooker",
  "air-fryer": "Air fryer",
  "rice-cooker": "Rice cooker",
  "sheet-pan": "Sheet pan",
  "dutch-oven": "Dutch oven",
  "cast-iron": "Cast iron",
  wok: "Wok",
  grill: "Grill",
  smoker: "Smoker",
  blender: "Blender",
  "food-processor": "Food processor",
} as const satisfies Partial<Record<StickerId, string>>;

export type GearKey = keyof typeof GEAR;

export const GEAR_KEYS = Object.keys(GEAR) as GearKey[];

// An oven, a stovetop and basic pans.
const ASSUMED: GearKey[] = ["oven", "stovetop", "sheet-pan"];

export const isUse = (value: unknown): value is GearUse =>
  typeof value === "string" && Object.hasOwn(USES, value);

export function gearUse(
  stored: Record<string, GearUse>,
  key: GearKey,
): GearUse {
  return stored[key] ?? (ASSUMED.includes(key) ? "a-lot" : "ask-first");
}
