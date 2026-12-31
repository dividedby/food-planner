import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./Basket.module.css";

/** Loose fruit and vegetables in the pantry. */
export function Basket({
  stickerId,
  size = 56,
}: {
  stickerId: StickerId;
  size?: number;
}) {
  return (
    <svg
      className={styles.basket}
      viewBox="0 0 64 64"
      width={size}
      height={size}
      aria-hidden="true"
    >
      <path
        d="M7 44C7 -6 57 -6 57 44"
        fill="none"
        stroke="#96562f"
        strokeWidth="3.5"
      />
      <g transform="translate(10 3)">
        <MealSticker id={stickerId} size={44} />
      </g>
      <path
        d="M6 44h52l-4 14.5c-.6 2.3-2 3.5-4.5 3.5h-35c-2.5 0-3.9-1.2-4.5-3.5z"
        fill="#d79a5b"
      />
      <path d="M9 53h46" stroke="#96562f" strokeWidth="2" />
      <path
        d="M19 46l1.5 15M32 46v15M45 46l-1.5 15"
        stroke="#b9763d"
        strokeWidth="2.5"
      />
      <rect x="3" y="40" width="58" height="7" rx="3.5" fill="#96562f" />
    </svg>
  );
}
