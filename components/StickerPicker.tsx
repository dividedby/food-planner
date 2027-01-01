import { NONE_FIT } from "@/lib/recipes/categories";
import { STICKERS, type StickerId } from "@/lib/stickers";
import { ChoiceRadio } from "./ChoiceRadio";
import styles from "./StickerPicker.module.css";

const GROUPS = [
  ["dinners", "Dishes"],
  ["ingredients", "Meat and produce"],
  ["pantry", "Pantry"],
  ["packaging", "Packages"],
  ["kitchen-nights-app", "Kitchen and more"],
] as const;

const IDS = Object.keys(STICKERS) as StickerId[];

/** "ground-beef" is read out as "Ground beef". */
const nameOf = (id: string) =>
  id.charAt(0).toUpperCase() + id.slice(1).replaceAll("-", " ");

export function StickerPicker({
  name,
  defaultValue = "",
  error,
}: {
  name: string;
  /** A sticker id, "none", or "" to have one picked */
  defaultValue?: string;
  error?: string;
}) {
  const errorId = `${name}-error`;
  return (
    <fieldset
      className={styles.picker}
      aria-describedby={error ? errorId : undefined}
    >
      <legend className={styles.legend}>Its sticker</legend>
      {error && <p id={errorId}>{error}</p>}
      <div className={styles.two}>
        <ChoiceRadio
          name={name}
          value=""
          label="Pick for me"
          defaultChecked={!defaultValue}
        />
        <ChoiceRadio
          name={name}
          value={NONE_FIT}
          label="None of these fit"
          defaultChecked={defaultValue === NONE_FIT}
        />
      </div>
      <details open={Object.hasOwn(STICKERS, defaultValue)}>
        <summary className={styles.summary}>All stickers</summary>
        {GROUPS.map(([file, heading]) => (
          <div key={file}>
            <h3 className={styles.heading}>{heading}</h3>
            <div className={styles.grid}>
              {IDS.filter((id) => STICKERS[id] === file).map((id) => (
                <ChoiceRadio
                  key={id}
                  name={name}
                  value={id}
                  label={nameOf(id)}
                  stickerId={id}
                  stickerOnly
                  defaultChecked={defaultValue === id}
                />
              ))}
            </div>
          </div>
        ))}
      </details>
    </fieldset>
  );
}
