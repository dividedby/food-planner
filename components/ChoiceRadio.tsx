import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./ChoiceRadio.module.css";

/** A ChoiceTile for forms: a real radio, so it works before any JavaScript. */
export function ChoiceRadio({
  name,
  value,
  label,
  stickerId,
  defaultChecked,
  stickerOnly,
  autoFocus,
}: {
  name: string;
  value: string;
  label: string;
  stickerId?: StickerId;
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
        <span className={stickerOnly ? styles.unseen : undefined}>{label}</span>
      </span>
    </label>
  );
}
