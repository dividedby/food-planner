import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./Tub.module.css";

/** Loose fruit and vegetables in the fridge. */
export function Tub({
  stickerId,
  size = 56,
}: {
  stickerId: StickerId;
  size?: number;
}) {
  return (
    <svg
      className={styles.tub}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <path
        className={styles.body}
        d="M7 22h50l-4 33c-.5 4-3 6-6 6H17c-3 0-5.5-2-6-6z"
      />
      <path
        className={styles.water}
        d="M8.5 28h47L52 55c-.5 3-2 4-5 4H17c-3 0-4.5-1-5-4z"
      />
      <path
        d="M7 22h50l-4 33c-.5 4-3 6-6 6H17c-3 0-5.5-2-6-6z"
        fill="none"
        stroke="#3f74e0"
        strokeWidth="2.6"
      />
      <rect x="3" y="13" width="58" height="10" rx="4" fill="#3f74e0" />
      <g transform="translate(15 24)">
        <MealSticker id={stickerId} size={34} />
      </g>
    </svg>
  );
}
