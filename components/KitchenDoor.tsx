"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import { arrived, headingTo, isPlain, setOff } from "@/lib/kitchen/arriving";
import { KitchenInside, type KitchenPlace } from "./KitchenInside";
import { MealSticker } from "./MealSticker";
import styles from "./KitchenDoor.module.css";

const NAMES = { fridge: "Fridge", freezer: "Freezer", pantry: "Pantry" };

// The .42s swing in the stylesheet, plus a beat
const SWING_MS = 460;

type Props = { place: KitchenPlace; children: ReactNode } & (
  { href: string; onOpen?: never } | { onOpen: () => void; href?: never }
);

/**
 * A closed door that fills its box and swings open on tap, showing `children`
 * (KitchenShelves) behind it, then goes to `href` or calls `onOpen`.
 */
export function KitchenDoor({ place, href, onOpen, children }: Props) {
  const router = useRouter();
  const [swinging, setSwinging] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const link = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    // Close brought us back: focus its door.
    if (arrived(`shut ${place}`)) link.current?.focus();
  }, [place]);
  useEffect(() => {
    // Back can bring a page back just as it was left, door open.
    const shut = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      clearTimeout(timer.current);
      setSwinging(false);
    };
    addEventListener("pageshow", shut);
    return () => {
      removeEventListener("pageshow", shut);
      clearTimeout(timer.current);
    };
  }, []);

  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  function swing(then: () => void) {
    setSwinging(true);
    timer.current = setTimeout(then, SWING_MS);
  }

  function open() {
    if (swinging) return;
    if (still()) return onOpen?.();
    swing(() => {
      // Shut again in case the door stays on screen
      setSwinging(false);
      onOpen?.();
    });
  }

  function follow(event: MouseEvent) {
    // A new tab or window is the browser's to open.
    if (!isPlain(event)) return;
    const spot = `open ${place}` as const;
    if (still()) {
      setOff(spot, event.currentTarget);
      return;
    }
    event.preventDefault();
    if (swinging) return;
    setOff(spot, event.currentTarget);
    swing(() => {
      // Something else was tapped while it swung: that wins.
      if (headingTo(spot)) router.push(href!);
      else setSwinging(false);
    });
  }

  const label = <span className={styles.label}>{NAMES[place]}</span>;
  const face =
    place === "pantry" ? (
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
    );

  return (
    <div
      className={`${styles.door} ${styles[place]} ${swinging ? styles.swing : ""}`}
    >
      <div className={styles.behind} inert>
        <KitchenInside place={place}>{children}</KitchenInside>
      </div>
      {href ? (
        <Link
          ref={link}
          href={href}
          className={styles.button}
          aria-label={`Open the ${place}`}
          data-door={place}
          onClick={follow}
        >
          {face}
        </Link>
      ) : (
        <button
          type="button"
          className={styles.button}
          aria-label={`Open the ${place}`}
          onClick={open}
        >
          {face}
        </button>
      )}
    </div>
  );
}
