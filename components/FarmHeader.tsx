import Link from "next/link";
import type { ReactNode } from "react";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import { PicnicBlanket } from "./PicnicBlanket";
import styles from "./FarmHeader.module.css";

const ANIMALS = {
  cow: "beef",
  pig: "pork",
  hen: "chicken",
  fish: "fish",
} as const satisfies Record<string, StickerId>;

export function FarmHeader({
  title,
  scene,
  animal,
  settingsHref,
}: {
  title?: string;
  scene: "full" | "hills";
  animal?: keyof typeof ANIMALS;
  settingsHref?: string;
}) {
  const low = scene === "hills" && !title;
  return (
    <header className={styles.header}>
      <div
        className={`${styles.scene} ${low ? styles.low : styles[scene]} ${settingsHref ? styles.withGear : ""}`}
      >
        {scene === "full" ? <FullScene /> : <Hills />}
        {title && <h1 className={styles.title}>{title}</h1>}
        {scene === "full" ? (
          <>
            <span className={`${styles.animal} ${styles.cow}`}>
              <MealSticker id={ANIMALS.cow} size={60} />
            </span>
            <span className={`${styles.animal} ${styles.pig}`}>
              <MealSticker id={ANIMALS.pig} size={48} />
            </span>
            <span className={`${styles.animal} ${styles.hen}`}>
              <MealSticker id={ANIMALS.hen} size={44} />
            </span>
          </>
        ) : (
          animal &&
          !low && (
            <span className={`${styles.animal} ${styles.one}`}>
              <MealSticker id={ANIMALS[animal]} size={62} />
            </span>
          )
        )}
        {settingsHref && (
          <Link
            href={settingsHref}
            className={styles.gear}
            aria-label="Settings"
          >
            <svg
              viewBox="0 0 24 24"
              width="22"
              height="22"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="12" cy="12" r="3.5" />
              <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2" />
            </svg>
          </Link>
        )}
      </div>
      <PicnicBlanket />
    </header>
  );
}

// The hills stretch to the width. The sky and barn keep their shape and hold
// to the right edge.
function FullScene() {
  return (
    <svg className={styles.backdrop} aria-hidden="true">
      <RightEdge>
        <g className={styles.stars}>
          <circle cx="150" cy="20" r="1.5" />
          <circle cx="195" cy="38" r="1.2" />
          <circle cx="110" cy="50" r="1.4" />
          <circle cx="235" cy="16" r="1.4" />
          <circle cx="30" cy="56" r="1.2" />
        </g>
        <g className={styles.clouds}>
          <path d="M176 34c0-9 13-11 16-4 7-3 13 2 11 8h-34c-1-3 3-5 7-4z" />
          <path d="M96 58c0-7 11-9 14-3 6-2 10 2 9 6H90c0-3 3-4 6-3z" />
        </g>
        <circle className={styles.sun} cx="232" cy="24" r="14" />
        <circle className={styles.moonShadow} cx="239" cy="19" r="12" />
      </RightEdge>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 308 126"
        preserveAspectRatio="none"
      >
        <path
          className={styles.farHill}
          d="M0 88c50-34 110-26 160-6s100 10 148-14v58H0z"
        />
      </svg>
      <RightEdge>
        <g transform="translate(222 42)">
          <path d="M0 20L22 2l22 18v26H0z" fill="#e2505c" />
          <path
            d="M-4 22L22 0l26 22"
            fill="none"
            stroke="#fff"
            strokeWidth="5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <path
            d="M12 46V28h20v18M12 28l20 18M32 28L12 46"
            fill="none"
            stroke="#fff"
            strokeWidth="2.5"
          />
        </g>
      </RightEdge>
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 308 126"
        preserveAspectRatio="none"
      >
        <path
          className={styles.nearHill}
          d="M0 104c70-24 130-4 180-2 50 1 90-8 128-18v42H0z"
        />
      </svg>
    </svg>
  );
}

// Children are drawn in the 308-wide coordinates of the reference scene.
function RightEdge({ children }: { children: ReactNode }) {
  return (
    <svg x="100%" overflow="visible">
      <g transform="translate(-308 0)">{children}</g>
    </svg>
  );
}

function Hills() {
  return (
    <svg
      className={styles.backdrop}
      viewBox="0 0 308 80"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className={styles.farHill} d="M0 60c70-30 180-26 308-8v28H0z" />
      <path className={styles.nearHill} d="M0 74c90-22 200-16 308-10v16H0z" />
    </svg>
  );
}
