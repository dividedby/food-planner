"use client";

// Keeps the keyboard's place between the closed kitchen and an open one.
// Without JavaScript these are plain links.

import Link from "next/link";
import { useEffect, useRef } from "react";
import { justOpened } from "@/components/KitchenDoor";
import type { Place } from "@/lib/kitchen/items";

/** Takes focus when a door led here. */
export function CloseLink({
  place,
  className,
}: {
  place: Place;
  className: string;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // It's stuck in view, so there's nothing to scroll to.
    if (justOpened(place)) ref.current?.focus({ preventScroll: true });
  }, [place]);
  return (
    <Link ref={ref} href={`/kitchen?from=${place}`} className={className}>
      Close
    </Link>
  );
}

/** After Close: focus that door, then drop the query so a reload doesn't. */
export function FocusDoor({ from }: { from: Place }) {
  useEffect(() => {
    document.querySelector<HTMLElement>(`[data-door="${from}"]`)?.focus();
    history.replaceState(null, "", "/kitchen");
  }, [from]);
  return null;
}
