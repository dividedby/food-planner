import Link from "next/link";
import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./SettingsTile.module.css";

export function SettingsTile({
  stickerId,
  name,
  value,
  href,
}: {
  stickerId: StickerId;
  name: string;
  /** What it's set to */
  value: string;
  href: string;
}) {
  return (
    <Link href={href} className={styles.tile}>
      <MealSticker id={stickerId} size={46} />
      <b>{name}</b>
      <span className={styles.value}>{value}</span>
    </Link>
  );
}
