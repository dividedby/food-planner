import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Fragment } from "react";
import kitchen from "@/app/kitchen/kitchen.module.css";
import { frozenHappened, whatHappened } from "@/app/kitchen/said";
import { Done } from "@/app/settings/food-rules/Done";
import { BasketCount } from "@/components/BasketCount";
import { BottomNav } from "@/components/BottomNav";
import { DinnerPlate } from "@/components/DinnerPlate";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital } from "@/lib/allergy/choices";
import { getCheckOff } from "@/lib/db/check-off";
import { getDb, type Db } from "@/lib/db/client";
import { getFrozen, getItem } from "@/lib/db/kitchen";
import { getDropped, getList } from "@/lib/db/list";
import { matchFood } from "@/lib/ingredients";
import { identity } from "@/lib/kitchen/items";
import { foodName } from "@/lib/kitchen/stock";
import { today } from "@/lib/today";
import { mondayOf } from "@/lib/week";
import {
  checkOffFromList,
  clearPassed,
  dropFromPlate,
  putBackFood,
  undoChecked,
  undoDropped,
} from "./actions";
import styles from "./list.module.css";
import {
  basketFood,
  checkedWords,
  dayWords,
  extraFood,
  freezerWords,
  freezeWords,
  listWords,
  NO_INGREDIENTS,
  passedWords,
  plateFood,
  totalWords,
} from "./said";

export const metadata: Metadata = { title: "List" };

// After checking off, and on the way back from "Freeze the extra".
const AFTER_CHECK = [
  "checked",
  "froze",
  "froze-before",
  "freeze-gone",
  "freeze-out",
];

/** What's said on the way back from "Freeze the extra". */
function frozeSaid(db: Db, did: unknown, id: number, day: string) {
  if (did === "froze") return frozenHappened(did, getFrozen(db, id), day);
  if (did === "froze-before") return frozenHappened("already", undefined, day);
  if (did === "freeze-gone") {
    return whatHappened("gone", undefined, "fridge", day);
  }
  if (did === "freeze-out") {
    const item = getItem(db, id);
    return item && whatHappened("nofreeze", item, item.place, day);
  }
}

/** A link for each food checked off that's worth freezing and still there. */
function freezeOffers(db: Db, token: string, day: string) {
  const record = getCheckOff(db, token);
  if (record?.kind !== "check") return [];
  return record.items.flatMap(({ key, name, row, freeze, back, froze }) => {
    const now = row && getItem(db, row.after.id);
    if (back || froze || !freeze || !now || now.level === "out") return [];
    // The id of a removed row can go to another food.
    if (identity(now.name) !== key) return [];
    const words = freezeWords(freeze, day);
    // After "Add all", each has to say which food it means.
    const which = record.items.length > 1 ? capital(name) : "";
    return {
      key,
      name,
      words: which && words ? `${which}: ${words}` : which || words,
      href: `/kitchen/item/${now.id}/freeze?from=list&undo=${token}`,
    };
  });
}

export default async function List({ searchParams }: PageProps<"/list">) {
  await connection();
  const { did, undo, at, id, basket: open } = await searchParams;
  const now = today();
  const db = getDb();
  const { dinners, totals, extras, passed, basket } = getList(db, now);
  const token = typeof undo === "string" ? undo : "";
  const dropped = getDropped(db, token);
  const checked = getCheckOff(db, token);
  const afterCheck = AFTER_CHECK.includes(String(did));
  const offers = afterCheck ? freezeOffers(db, token, now) : [];
  const canUndo =
    afterCheck &&
    checked?.kind === "check" &&
    checked.items.some((item) => !item.back);
  const said =
    listWords(did, dropped, now) ??
    frozeSaid(db, did, Number(id), now) ??
    checkedWords(did, checked, basket);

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
        <Done of={`${did} ${undo} ${at} ${id}`} className={kitchen.done}>
          {/* Nothing at all when there's nothing to say, or it takes focus */}
          {(said || offers.length > 0) && (
            <>
              {said}
              {offers.map((offer) => (
                <span key={offer.key} className={styles.offer}>
                  {offer.words}{" "}
                  <Link
                    href={offer.href}
                    className={kitchen.link}
                    aria-label={`Freeze the extra ${offer.name}`}
                  >
                    Freeze the extra
                  </Link>
                </span>
              ))}
            </>
          )}
        </Done>
        {canUndo && (
          <form action={undoChecked} className={styles.undo}>
            <input type="hidden" name="token" value={token} />
            <button type="submit" className={kitchen.secondary}>
              Undo
            </button>
          </form>
        )}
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
              checkOff={checkOffFromList}
              addAll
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
            foods={extras.map(extraFood)}
            checkOff={checkOffFromList}
            totals={totalsFor(extras.map((extra) => matchFood(extra.name)?.id))}
          />
        )}
        <div className={styles.foot}>
          {basket.length > 0 && (
            // The query opens the list, with or without JavaScript.
            <BasketCount count={basket.length} href="?basket=open#basket" />
          )}
          <div className={styles.add}>
            <PrimaryButton href="/list/add">Add something</PrimaryButton>
          </div>
        </div>
        {basket.length > 0 && (
          <details id="basket" className={kitchen.block} open={open === "open"}>
            <summary className={kitchen.summary}>In the basket</summary>
            <ul className={kitchen.rows}>
              {basket.map(basketFood).map((food) => (
                <li key={food.key} className={styles.extra}>
                  <span className={styles.what}>
                    <b>{capital(food.name)}</b>
                    <span>{food.amount}</span>
                  </span>
                  <form action={putBackFood} autoComplete="off">
                    <input type="hidden" name="key" value={food.key} />
                    <button
                      type="submit"
                      className={kitchen.secondary}
                      aria-label={`Put back ${food.name}`}
                    >
                      Put back
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </details>
        )}
      </main>
      <BottomNav current="list" />
    </>
  );
}
