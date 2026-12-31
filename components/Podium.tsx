import type { StickerId } from "@/lib/stickers";
import { GearLink } from "./GearLink";
import { MealSticker } from "./MealSticker";
import { PicnicBlanket } from "./PicnicBlanket";
import styles from "./Podium.module.css";

// First, second and third
const STICKER_SIZES = [84, 74, 76];

/**
 * The Stats header in place of a FarmHeader: the three dinners made most,
 * with the PicnicBlanket below.
 */
export function Podium({
  title,
  places,
  settingsHref,
}: {
  title: string;
  /** Most made first. Only three fit. */
  places: { stickerId: StickerId; name: string; count: number }[];
  settingsHref?: string;
}) {
  return (
    <header className={styles.header}>
      <div className={styles.scene}>
        <svg
          className={styles.hill}
          viewBox="0 0 308 166"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M0 126c90-30 210-30 308 0v40H0z" />
        </svg>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.caption}>Made the most</p>
        {settingsHref && <GearLink href={settingsHref} />}
        <ol className={styles.podium}>
          {places.slice(0, 3).map((place, rank) => (
            <li key={place.name} className={styles.place}>
              <span className={styles.sticker}>
                <MealSticker id={place.stickerId} size={STICKER_SIZES[rank]} />
              </span>
              <b className={styles.count}>{place.count}</b>
              {place.name}
            </li>
          ))}
        </ol>
      </div>
      <PicnicBlanket />
    </header>
  );
}
