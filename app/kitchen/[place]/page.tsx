import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { KitchenInside } from "@/components/KitchenInside";
import { KitchenShelf } from "@/components/KitchenShelf";
import { PrimaryButton } from "@/components/PrimaryButton";
import { ShelfFood } from "@/components/ShelfFood";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { listItems } from "@/lib/db/kitchen";
import { isPlace } from "@/lib/kitchen/items";
import { shelfOrder } from "@/lib/kitchen/shelf-picture";
import { dayLabel } from "@/lib/kitchen/use-soon";
import { today } from "@/lib/today";
import { gotMore } from "../actions";
import { CloseLink } from "../focus";
import styles from "../kitchen.module.css";
import { Picture } from "../Picture";
import { whatHappened } from "../said";
import { wasField } from "../was";

export async function generateMetadata({
  params,
}: PageProps<"/kitchen/[place]">): Promise<Metadata> {
  const { place } = await params;
  return isPlace(place) ? { title: capital(place) } : {};
}

export default async function Open({
  params,
  searchParams,
}: PageProps<"/kitchen/[place]">) {
  await connection();
  const { place } = await params;
  if (!isPlace(place)) notFound();
  const { did, id } = await searchParams;
  const day = today();
  const items = listItems(getDb(), place);
  const about = items.find((item) => String(item.id) === id);
  const shelf = shelfOrder(
    items.filter((item) => item.level !== "out"),
    place,
  );
  const out = items.filter((item) => item.level === "out");

  return (
    <>
      <FarmHeader scene="hills" title={capital(place)} />
      <main className={styles.page}>
        <Done of={`${did} ${id}`} className={styles.done}>
          {whatHappened(did, about, place, day)}
        </Done>
        <div className={styles.open}>
          <KitchenInside place={place} open>
            {shelf.length ? (
              <KitchenShelf wrap>
                {shelf.map((item) => (
                  <ShelfFood
                    key={item.id}
                    href={`/kitchen/item/${item.id}`}
                    picture={
                      <Picture name={item.name} place={place} size={46} />
                    }
                    name={capital(item.name)}
                    low={item.level === "low"}
                    day={item.useBy ? dayLabel(item.useBy, day) : undefined}
                  />
                ))}
              </KitchenShelf>
            ) : (
              <p className={styles.bare}>
                Room for plenty. Add what you’ve got.
              </p>
            )}
          </KitchenInside>
        </div>

        {out.length > 0 && (
          <details className={styles.block}>
            <summary className={styles.summary}>Run out ({out.length})</summary>
            <ul className={styles.rows}>
              {out.map((item) => (
                <li key={item.id} className={styles.ranOut}>
                  <Link
                    href={`/kitchen/item/${item.id}`}
                    className={styles.link}
                  >
                    {capital(item.name)}
                  </Link>
                  <form action={gotMore.bind(null, item.id)}>
                    {wasField(item)}
                    <button type="submit" className={styles.secondary}>
                      Got more{" "}
                      <span className={styles.unseen}>{item.name}</span>
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className={styles.bar}>
          <CloseLink place={place} className={styles.close} />
          <div className={styles.grow}>
            <PrimaryButton href={`/kitchen/add?place=${place}`}>
              Add food
            </PrimaryButton>
          </div>
        </div>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
