import Link from "next/link";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./ChoiceTile.module.css";

export function ChoiceTile({
  stickerId,
  label,
  selected,
  name,
  value,
  onClick,
  href,
}: {
  stickerId: StickerId;
  label: string;
  /** Left out where none of the tiles can be the one picked */
  selected?: boolean;
  /** With `value`, the tile submits its form, sending the two */
  name?: string;
  value?: string;
  onClick?: () => void;
  /** Makes it a link that looks the same */
  href?: string;
}) {
  const content = (
    <>
      <MealSticker id={stickerId} size={38} />
      {label}
    </>
  );
  if (href) {
    return (
      <Link href={href} className={styles.tile}>
        {content}
      </Link>
    );
  }
  return (
    <button
      type={name ? "submit" : "button"}
      name={name}
      value={value}
      className={styles.tile}
      aria-pressed={selected}
      onClick={onClick}
    >
      {content}
    </button>
  );
}
