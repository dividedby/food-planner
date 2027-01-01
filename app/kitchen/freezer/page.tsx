import type { Metadata } from "next";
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
import { listFrozen } from "@/lib/db/kitchen";
import { frozenGroups, showAmount } from "@/lib/kitchen/freezer";
import { shortDay } from "@/lib/kitchen/use-soon";
import { today } from "@/lib/today";
import { Cube } from "../Cube";
import { CloseLink } from "../focus";
import styles from "../kitchen.module.css";
import { frozenHappened } from "../said";

export const metadata: Metadata = { title: "Freezer" };

export default async function Freezer({
  searchParams,
}: PageProps<"/kitchen/freezer">) {
  await connection();
  const { did, id } = await searchParams;
  const day = today();
  const foods = listFrozen(getDb());
  const about = foods.find((food) => String(food.id) === id);

  return (
    <>
      <FarmHeader scene="hills" title="Freezer" />
      <main className={styles.page}>
        <Done of={`${did} ${id}`} className={styles.done}>
          {frozenHappened(did, about, day)}
        </Done>
        <div className={styles.open}>
          <KitchenInside place="freezer" open>
            {foods.length ? (
              frozenGroups(foods, day).map((group) => (
                <KitchenShelf key={group.heading} heading={group.heading} wrap>
                  {group.foods.map((food) => (
                    <ShelfFood
                      key={food.id}
                      href={`/kitchen/freezer/${food.id}`}
                      picture={<Cube food={food} today={day} size={62} />}
                      name={capital(food.name)}
                      amount={showAmount(food.quantity, food.unit)}
                      day={
                        <>
                          <span className={styles.unseen}>frozen </span>
                          {shortDay(food.frozenOn, day)}
                        </>
                      }
                    />
                  ))}
                </KitchenShelf>
              ))
            ) : (
              <p className={styles.bare}>
                Nothing frozen yet. Put something by for later.
              </p>
            )}
          </KitchenInside>
        </div>

        <div className={styles.bar}>
          <CloseLink place="freezer" className={styles.close} />
          <div className={styles.grow}>
            <PrimaryButton href="/kitchen/freezer/add">
              Freeze something
            </PrimaryButton>
          </div>
        </div>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
