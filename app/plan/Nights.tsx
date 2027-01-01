"use client";

import { unstable_rethrow } from "next/navigation";
import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type PointerEvent as ReactPointerEvent,
} from "react";
import kitchen from "@/app/kitchen/kitchen.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { DropSlot } from "@/components/DropSlot";
import { NightCard } from "@/components/NightCard";
import { canDrop, canLift, type DragNight } from "@/lib/drag";
import styles from "./plan.module.css";

export type WeekNight = DragNight & {
  /** "Friday" */
  weekday: string;
  /** Its plan as the page shows it, as `planWas` gives it */
  was: string;
  card: Omit<ComponentProps<typeof NightCard>, "grip" | "lifted">;
};

/** A card off its place: where it is, and the night under it. */
type Held = { from: number; over?: number; dx: number; dy: number };

/** How far a pointer moves before it's a drag and not a tap */
const LIFT_PX = 6;

/** The Week's cards. A planned one can be dragged to another night. */
export function Nights({
  nights,
  move,
}: {
  nights: WeekNight[];
  move: (from: string, data: FormData) => Promise<void>;
}) {
  const items = useRef<(HTMLLIElement | null)[]>([]);
  /** Ends the press under way, taking its listeners off */
  const stop = useRef<() => void>(null);
  const swallowClick = useRef(false);
  const [dragged, setDragged] = useState<Held | null>(null);
  // Stays where it was dropped while it saves, and goes back if that fails.
  const [sent, setSent] = useOptimistic<Held | null>(null);
  const [saving, startSaving] = useTransition();
  const [failures, setFailures] = useState(0);
  const held = dragged ?? sent;

  useEffect(() => () => stop.current?.(), []);

  function send(from: number, over: number) {
    const source = items.current[from]!.getBoundingClientRect();
    const target = items.current[over]!.getBoundingClientRect();
    const data = new FormData();
    data.set("was", nights[from].was);
    data.set("to", `${nights[over].date} ${nights[over].was}`);
    data.set("via", "week");
    startSaving(async () => {
      const dx = target.left - source.left;
      const dy = target.top - source.top;
      setSent({ from, over, dx, dy });
      try {
        await move(nights[from].date, data);
      } catch (error) {
        // A redirect is how the action answers.
        unstable_rethrow(error);
        setFailures((count) => count + 1);
      }
    });
  }

  function press(from: number, event: ReactPointerEvent) {
    // A second finger is ignored.
    if (stop.current) return;
    swallowClick.current = false;
    if (saving || !canLift(nights[from])) return;
    if (!event.isPrimary || event.button !== 0) return;
    // By touch or pen only the grip picks up, so the page still scrolls.
    const onGrip = (event.target as Element).closest("[data-grip]");
    if (event.pointerType !== "mouse" && !onGrip) return;

    const { pointerId, pageX, pageY } = event;
    let lifted = false;

    const nightAt = (x: number, y: number) => {
      const found = items.current.findIndex((item, n) => {
        if (!item || !canDrop(nights[from], nights[n])) return false;
        const box = item.getBoundingClientRect();
        return x >= box.left && x < box.right && y >= box.top && y < box.bottom;
      });
      return found < 0 ? undefined : found;
    };

    /** `release` is left out when the card is to go back. */
    const end = (release?: PointerEvent) => {
      stop.current?.();
      if (!lifted) return;
      // The click that follows a drag isn't a tap.
      swallowClick.current = true;
      setDragged(null);
      const over = release && nightAt(release.clientX, release.clientY);
      if (over !== undefined) send(from, over);
    };

    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      // The button came up somewhere we didn't hear of.
      if (e.pointerType === "mouse" && !(e.buttons & 1)) return end();
      const dx = e.pageX - pageX;
      const dy = e.pageY - pageY;
      if (!lifted && Math.hypot(dx, dy) < LIFT_PX) return;
      if (!lifted) setFailures(0);
      lifted = true;
      setDragged({ from, over: nightAt(e.clientX, e.clientY), dx, dy });
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId === pointerId) end(e);
    };
    const onCancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) end();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") end();
    };
    const onBlur = () => end();

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onCancel);
    window.addEventListener("keydown", onKey);
    window.addEventListener("blur", onBlur);
    stop.current = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onCancel);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("blur", onBlur);
      stop.current = null;
    };
  }

  return (
    <>
      <Done of={failures} className={kitchen.done}>
        {failures > 0 && "That didn’t go through. Try again."}
      </Done>
      <ul className={styles.nights}>
        {nights.map((night, n) => (
          <li
            key={night.date}
            ref={(item) => {
              items.current[n] = item;
            }}
            className={
              held?.from === n
                ? styles.held
                : held?.over === n
                  ? styles.under
                  : undefined
            }
            onPointerDown={(event) => press(n, event)}
            onClickCapture={(event) => {
              // A click from the keyboard has no `detail`, and always goes.
              if (swallowClick.current && event.detail !== 0) {
                event.preventDefault();
                event.stopPropagation();
              }
            }}
          >
            <div
              className={styles.card}
              style={
                held?.from === n
                  ? { transform: `translate(${held.dx}px, ${held.dy}px)` }
                  : undefined
              }
            >
              <NightCard
                {...night.card}
                grip={canLift(night)}
                lifted={dragged?.from === n}
              />
            </div>
            {dragged?.over === n && (
              <div className={styles.slot}>
                <DropSlot day={night.weekday} swap={night.planned} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
