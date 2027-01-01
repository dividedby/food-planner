// What dragging a night's card may do. The gesture itself is in
// app/plan/Nights.tsx, which runs in the browser.

/** A night as dragging sees it. `fixed` is one that can't be changed. */
export type DragNight = { date: string; planned: boolean; fixed: boolean };

export const canLift = (night: DragNight) => night.planned && !night.fixed;

export const canDrop = (from: DragNight, to: DragNight) =>
  from.date !== to.date && !to.fixed;

/** What the DropSlot under the card says. */
export const slotWords = (weekday: string, planned: boolean) =>
  `${planned ? "Swap with" : "Drop on"} ${weekday}`;
