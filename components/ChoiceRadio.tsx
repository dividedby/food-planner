import type { ReactNode } from "react";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./ChoiceRadio.module.css";

/** A ChoiceTile for forms: a real radio, so it works before any JavaScript. */
export function ChoiceRadio({
  name,
  value,
  label,
  stickerId,
  picture,
  defaultChecked,
  stickerOnly,
  autoFocus,
}: {
  name: string;
  value: string;
  label: string;
  stickerId?: StickerId;
  /** Drawn above the label where a sticker doesn't do, such as Hearts */
  picture?: ReactNode;
  defaultChecked?: boolean;
  /** The label is read out but not shown */
  stickerOnly?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <label className={styles.choice} title={stickerOnly ? label : undefined}>
      <input
        type="radio"
        className={styles.input}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        autoFocus={autoFocus}
      />
      <span className={styles.tile}>
        {stickerId && <MealSticker id={stickerId} size={38} />}
        {picture}
        <span className={stickerOnly ? styles.unseen : undefined}>{label}</span>
      </span>
    </label>
  );
}
