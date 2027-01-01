"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Says what just happened and takes focus, so it's heard and the keyboard stays
 * put. `autoFocus` does it before any JavaScript loads. The status is always
 * there, so a screen reader hears it change.
 */
export function Done({
  children,
  of,
  className,
}: {
  children?: ReactNode;
  /** Changes with each thing done, also when the words don't */
  of: string | number;
  className?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  const said = Boolean(children);
  useEffect(() => {
    if (said) ref.current?.focus();
  }, [said, of]);
  return (
    <p
      ref={ref}
      role="status"
      tabIndex={-1}
      autoFocus={said}
      className={className}
    >
      {children}
    </p>
  );
}
