import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import list from "@/app/recipes/recipes.module.css";
import { BottomNav } from "@/components/BottomNav";
import { DayTile } from "@/components/DayTile";
import { FarmHeader } from "@/components/FarmHeader";
import { NightCard } from "@/components/NightCard";
import { badgeName } from "@/lib/badges";
import { getDb } from "@/lib/db/client";
import { getHousehold } from "@/lib/db/household";
import { listNights } from "@/lib/db/nights";
import { listRecipes } from "@/lib/db/recipes";
import {
  monthGrid,
  monthHref,
  monthLabel,
  monthName,
  monthOf,
  monthsBeside,
  readMonth,
  weekHref,
} from "@/lib/month";
import { startBy } from "@/lib/start-by";
import { today } from "@/lib/today";
import { cardDay, longDay, mondayOf, weekDays, weekdayName } from "@/lib/week";
import { PlanTabs } from "../PlanTabs";
import styles from "../plan.module.css";
import { emptyWords, longDinner, plannedMeal, recordedMeal } from "../said";

export const metadata: Metadata = { title: "Month" };

export default async function Month({
  searchParams,
}: PageProps<"/plan/month">) {
  await connection();
  const { month: asked } = await searchParams;
  const now = today();
  const month = readMonth(asked, now);
  const weeks = monthGrid(month);
  const days = weeks.flat().filter((day) => day !== undefined);
  const { before, after } = monthsBeside(month);
  const current = month === monthOf(now);

  const db = getDb();
  const nights = new Map(
    listNights(db, days[0], days.at(-1)!).map((night) => [night.date, night]),
  );
  const recipes = new Map(
    listRecipes(
      db,
      undefined,
      [...nights.values()].flatMap((night) => night.plannedRecipeId ?? []),
    ).map((recipe) => [recipe.id, recipe]),
  );

  /** A night as it's shown: what happened once recorded, otherwise the plan. */
  function shown(date: string) {
    const night = nights.get(date);
    const recipe = night?.plannedRecipeId
      ? recipes.get(night.plannedRecipeId)
      : undefined;
    const happened = recordedMeal(night);
    const meal = happened ?? plannedMeal(night, recipe);
    // The warning is the planned dinner's, so it goes once something happened.
    const warning = meal && !happened ? recipe?.warning : undefined;
    return { night, recipe, meal, warning };
  }

  function tile(date: string) {
    const { night, meal, warning } = shown(date);
    const past = date < now;
    const badge = night?.badge ?? undefined;
    const label = [
      longDay(date, now),
      meal?.name ?? (past || night?.locked ? "nothing planned" : "open"),
      badge && badgeName(badge),
      night?.locked && "locked",
      warning?.text,
    ]
      .filter(Boolean)
      .join(", ");
    return (
      <DayTile
        day={Number(date.slice(8))}
        stickerId={meal?.stickerId}
        rating={night?.rating ?? undefined}
        today={date === now}
        badge={badge}
        href={past && !meal && !badge ? undefined : `/plan/${date}`}
        label={label}
      />
    );
  }

  function tonight() {
    const { night, recipe, meal, warning } = shown(now);
    const { dinnerTime } = getHousehold(db);
    const total = longDinner(night, recipe, now);
    return (
      <NightCard
        day={cardDay(now)}
        tonight
        stickerId={meal?.stickerId}
        name={meal?.name ?? emptyWords(!night?.locked)}
        warning={warning}
        href={`/plan/${now}`}
        locked={night?.locked}
        badge={night?.badge ?? undefined}
        startBy={dinnerTime ? startBy(now, dinnerTime, total) : undefined}
      />
    );
  }

  return (
    <>
      <FarmHeader scene="full" title={monthName(month)} />
      <main className={list.page}>
        <PlanTabs
          current="month"
          week={weekHref(month, now)}
          month={monthHref(month)}
        />
        <nav className={styles.weeks} aria-label="Months">
          {before ? (
            <Link href={monthHref(before)} className={styles.beside}>
              Month before
            </Link>
          ) : (
            <span />
          )}
          <p id="month" className={styles.dates}>
            {monthLabel(month)}
          </p>
          {after ? (
            <Link href={monthHref(after)} className={styles.beside}>
              Month after
            </Link>
          ) : (
            <span />
          )}
        </nav>
        {!current && (
          <Link href="/plan/month" className={`${list.link} ${styles.back}`}>
            Back to this month
          </Link>
        )}
        <table className={styles.month} aria-labelledby="month">
          <thead>
            <tr>
              {weekDays(mondayOf(days[0])).map((day) => {
                const name = weekdayName(day);
                return (
                  <th key={name} scope="col">
                    <span aria-hidden="true">{name.slice(0, 3)}</span>
                    <span className={list.unseen}>{name}</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {weeks.map((week, n) => (
              <tr key={n}>
                {week.map((date, column) => (
                  <td key={column}>{date && tile(date)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {current && tonight()}
      </main>
      <BottomNav current="plan" />
    </>
  );
}
