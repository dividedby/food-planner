"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { KitchenInside, type KitchenPlace } from "./KitchenInside";
import { MealSticker } from "./MealSticker";
import styles from "./KitchenDoor.module.css";

const NAMES = { fridge: "Fridge", freezer: "Freezer", pantry: "Pantry" };

// The .42s swing in the stylesheet, plus a beat
const SWING_MS = 460;

/**
 * A closed door that fills its box and swings open on tap, showing `children`
 * (KitchenShelves) behind it, then calls onOpen.
 */
export function KitchenDoor({
  place,
  onOpen,
  children,
}: {
  place: KitchenPlace;
  onOpen: () => void;
  children: ReactNode;
}) {
  const [swinging, setSwinging] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function open() {
    if (swinging) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onOpen();
      return;
    }
    setSwinging(true);
    timer.current = setTimeout(() => {
      // Shut again in case the door stays on screen
      setSwinging(false);
      onOpen();
    }, SWING_MS);
  }

  const label = <span className={styles.label}>{NAMES[place]}</span>;

  return (
    <div
      className={`${styles.door} ${styles[place]} ${swinging ? styles.swing : ""}`}
    >
      <div className={styles.behind} inert>
        <KitchenInside place={place}>{children}</KitchenInside>
      </div>
      <button
        type="button"
        className={styles.button}
        aria-label={`Open the ${place}`}
        onClick={open}
      >
        {place === "pantry" ? (
          <>
            <span className={styles.leftLeaf}>
              <span className={styles.handle} />
            </span>
            <span className={styles.rightLeaf}>
              <span className={styles.handle} />
            </span>
            <span className={styles.across}>{label}</span>
          </>
        ) : (
          <span className={styles.panel}>
            <span className={styles.handle} />
            {label}
            {place === "fridge" && (
              <>
                <span className={styles.sunflower}>
                  <MealSticker id="sunflower" size={34} />
                </span>
                <span className={styles.tacos}>
                  <MealSticker id="tacos" size={38} />
                </span>
              </>
            )}
          </span>
        )}
      </button>
    </div>
  );
}
