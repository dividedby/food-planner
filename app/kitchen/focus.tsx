"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import type { KitchenPlace } from "@/components/KitchenInside";
import { arrived, isPlain, setOff } from "@/lib/kitchen/arriving";

/**
 * Takes focus when a door led here, and sends it back to that door. Without
 * JavaScript it's a plain link.
 */
export function CloseLink({
  place,
  className,
}: {
  place: KitchenPlace;
  className: string;
}) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // It's stuck in view, so there's nothing to scroll to.
    if (arrived(`open ${place}`)) ref.current?.focus({ preventScroll: true });
  }, [place]);
  return (
    <Link
      ref={ref}
      href="/kitchen"
      className={className}
      onClick={(event) => {
        if (isPlain(event)) setOff(`shut ${place}`, event.currentTarget);
      }}
    >
      Close
    </Link>
  );
}
