import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { getItem, type ShelfItem } from "@/lib/db/kitchen";
import { LEVELS } from "@/lib/kitchen/items";
import { today } from "@/lib/today";
import { remove, setDay, setLevel } from "../../actions";
import styles from "../../kitchen.module.css";
import { Picture } from "../../Picture";
import { whatHappened } from "../../said";
import { wasField } from "../../was";

export const metadata: Metadata = { title: "Food" };

const LEVEL_WORDS = { have: "Have it", low: "Low", out: "Out" };

function guessWords({ useBy, useBySetByHand }: ShelfItem) {
  if (useBySetByHand) return "You set this.";
  return useBy ? "Our guess." : "There’s no guess for this one.";
}

export default async function Item({
  params,
  searchParams,
}: PageProps<"/kitchen/item/[id]">) {
  await connection();
  const { id } = await params;
  const item = /^\d{1,9}$/.test(id) ? getItem(getDb(), Number(id)) : undefined;
  if (!item) notFound();
  const { did } = await searchParams;
  // A form keeps what was picked in it until the item itself changes.
  const shown = `${item.level} ${item.useBy} ${item.useBySetByHand}`;

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        <Done of={`${did} ${shown}`} className={styles.done}>
          {whatHappened(did, item, item.place, today())}
        </Done>
        <div className={styles.food}>
          <Picture name={item.name} place={item.place} size={72} />
          <h1>{capital(item.name)}</h1>
          <p>In the {item.place}</p>
        </div>

        <form action={setLevel.bind(null, item.id)} className={styles.block}>
          {wasField(item)}
          <h2 id="level">Got any?</h2>
          <div role="group" aria-labelledby="level" className={styles.levels}>
            {LEVELS.map((level) => (
              <button
                key={level}
                type="submit"
                name="level"
                value={level}
                aria-pressed={item.level === level}
              >
                {LEVEL_WORDS[level]}
              </button>
            ))}
          </div>
        </form>

        {item.level !== "out" && (
          <form
            key={shown}
            action={setDay.bind(null, item.id)}
            className={styles.block}
          >
            {wasField(item)}
            <h2>
              <label htmlFor="day">Use by</label>
            </h2>
            <div className={styles.day}>
              <input
                id="day"
                type="date"
                name="day"
                defaultValue={item.useBy ?? ""}
                aria-describedby="guess"
              />
              <button
                type="submit"
                name="do"
                value="save"
                className={styles.secondary}
              >
                Save
              </button>
              {item.useBy && (
                <button
                  type="submit"
                  name="do"
                  value="clear"
                  className={styles.secondary}
                >
                  No day
                </button>
              )}
            </div>
            <small id="guess">{guessWords(item)}</small>
          </form>
        )}

        {item.level !== "out" && (
          <Link
            href={`/kitchen/item/${item.id}/freeze`}
            className={styles.outlined}
          >
            Freeze some
          </Link>
        )}

        <form action={remove.bind(null, item.id)}>
          {wasField(item)}
          <button type="submit" className={styles.remove}>
            Remove from the {item.place}
          </button>
        </form>
        <PrimaryButton href={`/kitchen/${item.place}`}>
          Back to the {item.place}
        </PrimaryButton>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
