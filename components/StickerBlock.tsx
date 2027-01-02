import { NONE_FIT, SAME_STICKER } from "@/lib/recipes/categories";
import { STICKERS, type StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import { StickerPicker } from "./StickerPicker";
import styles from "./StickerBlock.module.css";

/**
 * The sticker a form will save, with the picker behind "Change it". The words
 * go by what the form was sent with, so it works before JavaScript loads.
 */
export function StickerBlock(props: Parameters<typeof StickerPicker>[0]) {
  const { defaultValue = "", error, current, suggested } = props;
  const picked = Object.hasOwn(STICKERS, defaultValue)
    ? (defaultValue as StickerId)
    : undefined;
  const none = defaultValue === NONE_FIT;
  const [shown, words] = picked
    ? [picked, "You picked it"]
    : none
      ? [suggested, "None of these fit"]
      : current && defaultValue === SAME_STICKER
        ? [current, "The one it has"]
        : [suggested, suggested ? "Picked for you" : "Picked when you save"];

  return (
    <div className={styles.block}>
      <h2>Sticker</h2>
      <div className={styles.row}>
        {shown && (
          <span className={styles.sticker}>
            <MealSticker id={shown} size="large" />
          </span>
        )}
        <b className={styles.words}>{words}</b>
        <details
          className={styles.change}
          open={Boolean(error || picked || none)}
        >
          <summary className={styles.summary}>Change it</summary>
          <StickerPicker {...props} />
        </details>
      </div>
    </div>
  );
}
