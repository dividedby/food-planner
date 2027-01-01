import { describe, expect, it } from "vitest";
import { canDrop, canLift, slotWords, type DragNight } from "@/lib/drag";

const night = (date: string, planned: boolean, fixed = false): DragNight => ({
  date,
  planned,
  fixed,
});
const planned = night("2027-01-07", true);

describe("dragging a night", () => {
  it.each([
    ["a planned night", planned, true],
    ["an open night", night("2027-01-08", false), false],
    ["a past, locked or recorded one", night("2027-01-05", true, true), false],
  ])("picks up %s: %s", (_, from, liftable) => {
    expect(canLift(from)).toBe(liftable);
  });

  it.each([
    ["an open night", night("2027-01-08", false), true],
    ["a planned night", night("2027-01-09", true), true],
    ["a fixed night", night("2027-01-09", false, true), false],
    ["the night it came from", planned, false],
  ])("drops on %s: %s", (_, to, droppable) => {
    expect(canDrop(planned, to)).toBe(droppable);
  });

  it("says whether it's a drop or a swap", () => {
    expect(slotWords("Friday", false)).toBe("Drop on Friday");
    expect(slotWords("Friday", true)).toBe("Swap with Friday");
  });
});
