import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Fragment } from "react";
import kitchen from "@/app/kitchen/kitchen.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { DinnerPlate } from "@/components/DinnerPlate";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { getDropped, getList } from "@/lib/db/list";
import { matchFood } from "@/lib/ingredients";
import { foodName } from "@/lib/kitchen/stock";
import { today } from "@/lib/today";
import { mondayOf } from "@/lib/week";
import { clearPassed, dropFromPlate, undoDropped } from "./actions";
import styles from "./list.module.css";
import {
  dayWords,
  extraSticker,
  freezerWords,
  listWords,
  NO_INGREDIENTS,
  passedWords,
  plateFood,
  totalWords,
} from "./said";

export const metadata: Metadata = { title: "List" };

export default async function List({ searchParams }: PageProps<"/list">) {
  await connection();
  const { did, undo, at } = await searchParams;
  const now = today();
  const db = getDb();
  const { dinners, totals, extras, passed } = getList(db, now);
  const token = typeof undo === "string" ? undo : "";
  const dropped = getDropped(db, token);

  // A dinner with nothing to buy, check or say of the freezer has no plate,
  // unless we can't know what it needs.
  const plates = dinners.filter(
    (dinner) => !dinner.listed || dinner.foods.length || dinner.freezer.length,
  );
  const isLater = (date: string) => mondayOf(date) > mondayOf(now);
  // Said once, before the first of next week's, when this week has dinners too.
  const nextWeek = dinners.some((dinner) => !isLater(dinner.date))
    ? plates.find((plate) => isLater(plate.date))?.date
    : undefined;
  const totalsFor = (foods: (string | undefined)[]) =>
    [...totals]
      .filter(([food]) => foods.includes(food))
      .map(([food, total]) => totalWords(food, total));

  return (
    <>
      <FarmHeader scene="hills" title="List" animal="cow" />
      <main className={kitchen.page}>
        <Done of={`${did} ${undo} ${at}`} className={kitchen.done}>
          {listWords(did, dropped, now)}
        </Done>
        {did === "dropped" && dropped && !dropped.undone && (
          <form action={undoDropped} className={styles.undo}>
            <input type="hidden" name="token" value={token} />
            <button type="submit" className={kitchen.secondary}>
              Undo
            </button>
          </form>
        )}
        {passed.map((dinner) => (
          <div
            key={dinner.date}
            className={`${kitchen.block} ${styles.passed}`}
          >
            <p>{passedWords(dinner, now)}</p>
            <form action={clearPassed.bind(null, dinner.date)}>
              <button
                type="submit"
                className={kitchen.secondary}
                aria-label={`Clear ${dinner.title}`}
              >
                Clear
              </button>
            </form>
          </div>
        ))}
        {!dinners.length ? (
          <div className={styles.empty}>
            <p>Plan a dinner and what it needs shows up here.</p>
            <Link href="/plan" className={kitchen.link}>
              Plan
            </Link>
          </div>
        ) : (
          !plates.length && (
            <p className={styles.empty}>
              You have everything for the dinners you’ve planned.
            </p>
          )
        )}
        {plates.map((dinner) => (
          <Fragment key={dinner.date}>
            {dinner.date === nextWeek && (
              <h2 className={styles.week}>Next week</h2>
            )}
            <DinnerPlate
              stickerId={dinner.sticker ?? "something-else"}
              day={dayWords(dinner.date, now)}
              name={dinner.title}
              href={`/plan/${dinner.date}`}
              locked={dinner.locked}
              drop={{
                action: dropFromPlate.bind(null, dinner.date),
                was: dinner.was,
              }}
              note={dinner.listed ? undefined : NO_INGREDIENTS}
              foods={dinner.foods.map(plateFood)}
              totals={totalsFor(
                dinner.foods.map((one) =>
                  "food" in one ? one.food : undefined,
                ),
              )}
              freezer={dinner.freezer.map(freezerWords)}
              optional={dinner.optional}
              have={dinner.have.map(foodName)}
              warning={dinner.warning}
            />
          </Fragment>
        ))}
        {extras.length > 0 && (
          <DinnerPlate
            name="Extras"
            foods={extras.map((extra) => ({
              stickerId: extraSticker(extra.name),
              name: capital(extra.name),
              amount: extra.amount ?? "",
            }))}
            totals={totalsFor(extras.map((extra) => matchFood(extra.name)?.id))}
          />
        )}
        <PrimaryButton href="/list/add">Add something</PrimaryButton>
      </main>
      <BottomNav current="list" />
    </>
  );
}
