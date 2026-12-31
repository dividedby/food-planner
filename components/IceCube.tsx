import type { Frost } from "@/lib/frost";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./IceCube.module.css";

// How far each drip hangs from the frost cap, light then heavy.
const DRIPS = {
  1: [5, 7, 4, 6, 4, 6],
  2: [9, 14, 7, 12, 8, 11],
};

/** Anything in the freezer. Frost grows with age (lib/frost). */
export function IceCube({
  stickerId,
  frost,
  size = 56,
}: {
  stickerId: StickerId;
  frost: Frost;
  size?: number;
}) {
  return (
    <svg
      className={styles.cube}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <path d="M7 17L17 5h42L51 17z" fill="#eef7ff" />
      <path d="M51 17l8-12v42l-8 12z" fill="#8fb9f2" />
      <rect x="7" y="16" width="45" height="44" rx="5" fill="#c3defc" />
      <g transform="translate(11 20)">
        <MealSticker id={stickerId} size={37} />
      </g>
      <rect
        x="7"
        y="16"
        width="45"
        height="44"
        rx="5"
        fill="#dcedff"
        fillOpacity=".22"
      />
      <path
        d="M12 23v13M12 41v4"
        stroke="#fff"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="46" cy="54" r="2" fill="#fff" />
      <circle cx="41" cy="56" r="1.3" fill="#fff" />
      {frost > 0 && <path d={cap(DRIPS[frost as 1 | 2])} fill="#fff" />}
    </svg>
  );
}

function cap([a, b, c, d, e, f]: number[]) {
  return `M6 18L17 4h43l-8 14c0 ${a}-6 ${a}-6 1 0 ${b}-8 ${b}-8 0 0 ${c}-7 ${c}-7 0 0 ${d}-9 ${d}-9 0 0 ${e}-7 ${e}-7 0 0 ${f}-9 ${f}-9-1z`;
}
