import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import kitchenStyles from "@/app/kitchen/kitchen.module.css";
import { Cube } from "@/app/kitchen/Cube";
import { Picture } from "@/app/kitchen/Picture";
import list from "@/app/recipes/recipes.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { LeftRow } from "@/components/LeftRow";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { getLeft, offering, showGuesses } from "@/lib/db/left";
import { recordedWas } from "@/lib/db/nights";
import { nightChanges } from "@/lib/db/recipes";
import { showAmount } from "@/lib/kitchen/freezer";
import { LEVEL_WORDS, LEVELS } from "@/lib/kitchen/items";
import { changes, type LeftRow as Row } from "@/lib/kitchen/left";
import { shortDay } from "@/lib/kitchen/use-soon";
import { today } from "@/lib/today";
import { isPlanDay } from "@/lib/week";
import { saveWhatsLeft } from "../../actions";
import styles from "../../plan.module.css";
import { leftOutWords } from "../../said";

export const metadata: Metadata = { title: "What’s left?" };

const asItIs = (row: Row): Row =>
  row.place === "freezer"
    ? { ...row, guess: "leave" }
    : { ...row, guess: row.item.level };

export default async function Left({
  params,
  searchParams,
}: PageProps<"/plan/[date]/left">) {
  await connection();
  const { date } = await params;
  if (!isPlanDay(date)) notFound();
  const query = await searchParams;
  const now = today();
  const db = getDb();
  // On the way from recording the night.
  const flow = query.new === "1";
  const left = getLeft(db, date, query, now);
  if (!left) redirect(`/plan/${date}`);
  const next = flow ? `/plan/${date}/rate` : `/plan/${date}`;
  if (!left.rows.length) redirect(next);

  // Guessed on the way here only, and not once something's been saved, so a
  // second save can't take the same food twice.
  const guessing = flow && offering(db, left.night);
  if (guessing) showGuesses(db, left.night, left.rows);
  const rows = guessing ? left.rows : left.rows.map(asItIs);
  const guessed = rows.filter(changes);
  const rest = rows.filter((row) => !changes(row));
  const leftOut = leftOutWords(query.out, nightChanges(db, left.night));
  const row = (one: Row) => <FoodRow key={one.item.id} row={one} today={now} />;

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={list.page}>
        <h1 className={styles.title}>What’s left?</h1>
        <Done of={leftOut} className={styles.news}>
          {leftOut}
        </Done>
        <p>
          {guessing && "Our guess. "}
          Change what’s wrong.
        </p>
        <form
          // Made anew when a row changes, and never refilled on Back.
          key={JSON.stringify(rows)}
          action={saveWhatsLeft.bind(null, date)}
          autoComplete="off"
          className={list.form}
        >
          <input type="hidden" name="record" value={recordedWas(left.night)} />
          <input type="hidden" name="picked" value={left.picked} />
          {flow && <input type="hidden" name="new" value="1" />}
          {guessing && <input type="hidden" name="guess" value="1" />}
          {guessed.length > 0 && (
            <div className={styles.left}>{guessed.map(row)}</div>
          )}
          {rest.length > 0 && (
            <details open={!guessed.length}>
              <summary className={kitchenStyles.summary}>
                Anything else running low?
              </summary>
              <div className={styles.left}>{rest.map(row)}</div>
            </details>
          )}
          <PrimaryButton type="submit">Save</PrimaryButton>
        </form>
        <Link href={next} className={`${list.link} ${styles.skip}`}>
          Skip for now
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}

/** A Fridge or Pantry food's levels, or what became of a freezing. */
function FoodRow({ row, today }: { row: Row; today: string }) {
  const { id, name } = row.item;
  const shared = { field: `row-${id}`, name: capital(name) };

  if (row.place !== "freezer") {
    const { place, level, useBy, useBySetByHand } = row.item;
    const was = { place, name, level, useBy, useBySetByHand };
    return (
      <LeftRow
        {...shared}
        picture={<Picture name={name} place={place} size={36} />}
        place={capital(place)}
        choices={LEVELS.map((value) => ({ value, label: LEVEL_WORDS[value] }))}
        picked={row.guess}
      >
        <input type="hidden" name={`was-${id}`} value={JSON.stringify(was)} />
      </LeftRow>
    );
  }

  const { quantity, unit, frozenOn } = row.item;
  const frozen = { name, quantity, unit, frozenOn };
  const amount =
    typeof row.guess === "number"
      ? [
          {
            value: String(row.guess),
            label: `${showAmount(row.guess, unit)} left`,
          },
        ]
      : [];
  return (
    <LeftRow
      {...shared}
      picture={<Cube food={row.item} today={today} size={40} />}
      place={`Freezer, ${showAmount(quantity, unit)}, frozen ${shortDay(frozenOn, today)}`}
      choices={[
        { value: "used", label: "Used it all" },
        ...amount,
        { value: "leave", label: "Leave it" },
      ]}
      picked={String(row.guess)}
    >
      <input
        type="hidden"
        name={`frozen-${id}`}
        value={JSON.stringify(frozen)}
      />
    </LeftRow>
  );
}
