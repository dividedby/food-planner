import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { KitchenDoor } from "@/components/KitchenDoor";
import { KitchenShelf } from "@/components/KitchenShelf";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import {
  listFrozen,
  listItems,
  type FrozenItem,
  type ShelfItem,
} from "@/lib/db/kitchen";
import { PLACES, type Place } from "@/lib/kitchen/items";
import { shelfOrder } from "@/lib/kitchen/shelf-picture";
import { START } from "@/lib/kitchen/start";
// Not a hook, whatever its name says.
import { dayLabel, useSoon as dueSoon } from "@/lib/kitchen/use-soon";
import { today } from "@/lib/today";
import { Cube } from "./Cube";
import styles from "./kitchen.module.css";
import { Picture } from "./Picture";

export const metadata: Metadata = { title: "Kitchen" };

const SOON_SHOWN = 6;
const PEEK = { fridge: 9, freezer: 3, pantry: 12 };

export default async function Kitchen({ searchParams }: PageProps<"/kitchen">) {
  await connection();
  const db = getDb();
  const day = today();
  const { added } = await searchParams;
  const items = PLACES.flatMap((place) => listItems(db, place));
  const shelved = (place: Place) =>
    shelfOrder(
      items.filter((item) => item.place === place && item.level !== "out"),
      place,
    );
  const frozen = listFrozen(db);
  const empty = !frozen.length && items.every((item) => item.level === "out");
  const soon = dueSoon(items, day);

  const door = (place: Place) => (
    <KitchenDoor place={place} href={`/kitchen/${place}`}>
      <Peek place={place} items={shelved(place).slice(0, PEEK[place])} />
    </KitchenDoor>
  );
  const fill = (words: string) => (
    <Link href="/kitchen/start" className={styles.link}>
      {words}
    </Link>
  );

  return (
    <>
      <FarmHeader scene="hills" title="Kitchen" animal="pig" />
      <main className={styles.page}>
        <Done of={String(added)} className={styles.done}>
          {addedWords(added)}
        </Done>
        {empty && (
          <div className={styles.block}>
            <p>Nothing’s on the shelves yet.</p>
            {fill("Fill your kitchen")}
          </div>
        )}
        {soon.length > 0 && (
          <section className={styles.block} aria-labelledby="soon">
            <h2 id="soon">Use soon</h2>
            <Soon items={soon.slice(0, SOON_SHOWN)} today={day} />
            {soon.length > SOON_SHOWN && (
              <details>
                <summary className={styles.summary}>
                  and {soon.length - SOON_SHOWN} more
                </summary>
                <Soon items={soon.slice(SOON_SHOWN)} today={day} />
              </details>
            )}
          </section>
        )}
        <div className={styles.kitchen}>
          <div className={styles.freezerSpot}>
            <KitchenDoor place="freezer" href="/kitchen/freezer">
              <Frosty foods={frozen.slice(0, PEEK.freezer)} today={day} />
            </KitchenDoor>
          </div>
          <div className={styles.fridgeSpot}>{door("fridge")}</div>
          <div className={styles.pantrySpot}>{door("pantry")}</div>
        </div>
        <PrimaryButton href="/kitchen/add">Add food</PrimaryButton>
        {!empty && fill("Tick off what you have")}
        <Link href="/settings/gear" className={styles.link}>
          Kitchen gear
        </Link>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}

// The count is all the address can say.
function addedWords(added: string | string[] | undefined) {
  if (typeof added !== "string" || !/^\d{1,2}$/.test(added)) return;
  const count = Number(added);
  if (count > START.fridge.length + START.pantry.length) return;
  if (!count) return "Those were already in.";
  return `Added ${count} ${count === 1 ? "food" : "foods"}.`;
}

function Soon({
  items,
  today,
}: {
  items: (ShelfItem & { useBy: string })[];
  today: string;
}) {
  return (
    <ul className={styles.rows}>
      {items.map((item) => (
        <li key={item.id}>
          <Link href={`/kitchen/item/${item.id}`} className={styles.soon}>
            <span className={styles.soonPicture}>
              <Picture name={item.name} place={item.place} size={34} />
            </span>
            <span className={styles.name}>
              <b>{capital(item.name)}</b>
              <small>
                {capital(dayLabel(item.useBy, today))}, in the {item.place}
              </small>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The freezer's peek: the oldest few in their cubes. */
function Frosty({ foods, today }: { foods: FrozenItem[]; today: string }) {
  if (!foods.length) return null;
  return (
    <KitchenShelf>
      {foods.map((food) => (
        <Cube key={food.id} food={food} today={today} size={36} />
      ))}
    </KitchenShelf>
  );
}

/** What shows as a door swings open: pictures only. */
function Peek({ place, items }: { place: Place; items: ShelfItem[] }) {
  const shelves = [];
  for (let i = 0; i < items.length; i += 3) {
    shelves.push(items.slice(i, i + 3));
  }
  return shelves.map((shelf) => (
    <KitchenShelf key={shelf[0].id}>
      {shelf.map((item) => (
        <div key={item.id}>
          <Picture name={item.name} place={place} size={32} />
        </div>
      ))}
    </KitchenShelf>
  ));
}
