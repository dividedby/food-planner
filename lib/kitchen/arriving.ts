// Where a door or Close is taking us, so the keyboard's place can follow there.
// Held in memory only, in the browser: a load or reload starts with nothing.
// Using another link or button, or going Back, means we're not going after all.

import type { Place } from "./items";

/** A place's own page, or its closed door in the kitchen. */
type Spot = `${"open" | "shut"} ${Place | "freezer"}`;

let next: { spot: Spot; forget: () => void } | undefined;

export function setOff(spot: Spot, by: Element) {
  next?.forget();
  const drop = ({ target }: Event) => {
    if (target instanceof Element) {
      const used = target.closest("a[href], button");
      // Tapping the same one again is still going there.
      if (!used || used === by) return;
    }
    forget();
  };
  const forget = () => {
    removeEventListener("click", drop, true);
    removeEventListener("popstate", drop);
    next = undefined;
  };
  // Capture, so the click being handled now has already gone past.
  addEventListener("click", drop, true);
  addEventListener("popstate", drop);
  next = { spot, forget };
}

export const headingTo = (spot: Spot) => next?.spot === spot;

/** True once, where a door or Close was taking us. */
export function arrived(spot: Spot) {
  if (!headingTo(spot)) return false;
  next?.forget();
  return true;
}

/** Not a click meant to open a new tab or window. */
export const isPlain = (click: {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}) =>
  click.button === 0 &&
  !(click.metaKey || click.ctrlKey || click.shiftKey || click.altKey);
