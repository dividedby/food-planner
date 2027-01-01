import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { listItems } from "@/lib/db/kitchen";
import { identity, PLACES } from "@/lib/kitchen/items";
import { START, startName } from "@/lib/kitchen/start";
import { addStart } from "../actions";
import styles from "../kitchen.module.css";
import { Picture } from "../Picture";

export const metadata: Metadata = { title: "Fill your kitchen" };

export default async function Start({
  searchParams,
}: PageProps<"/kitchen/start">) {
  await connection();
  const db = getDb();
  const { did } = await searchParams;
  const places = PLACES.map((place) => {
    const here = new Set(
      listItems(db, place)
        .filter((item) => item.level !== "out")
        .map((item) => identity(item.name)),
    );
    const foods = START[place].map((id) => {
      const name = startName(id);
      return { id, name, isIn: here.has(identity(name)) };
    });
    return { place, foods };
  });
  const left = places.some(({ foods }) => foods.some((food) => !food.isIn));

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        <h1 className={styles.title}>Fill your kitchen</h1>
        <p>
          {left
            ? "Tick what you have, then add them all."
            : "All of these are already in."}
        </p>
        <Done of={String(did)} className={styles.done}>
          {did === "none"
            ? "Nothing’s ticked yet. Tick what you have first."
            : undefined}
        </Done>
        <form action={addStart} className={styles.form}>
          {places.map(({ place, foods }) => (
            <fieldset key={place} className={styles.group}>
              <legend>
                <h2>{capital(place)}</h2>
              </legend>
              <div className={styles.tiles}>
                {foods.map(({ id, name, isIn }) => {
                  const drawn = (
                    <>
                      <span className={styles.tilePicture}>
                        <Picture name={name} place={place} size={40} />
                      </span>
                      <span className={styles.tileName}>{name}</span>
                    </>
                  );
                  return isIn ? (
                    <div key={id} className={styles.tile}>
                      {drawn}
                      <small>already in</small>
                    </div>
                  ) : (
                    <label key={id} className={styles.tile}>
                      <input type="checkbox" name={place} value={id} />
                      {drawn}
                    </label>
                  );
                })}
              </div>
            </fieldset>
          ))}
          {left && <PrimaryButton type="submit">Add these</PrimaryButton>}
        </form>
        <Link href="/kitchen" className={styles.link}>
          Back to the kitchen
        </Link>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
