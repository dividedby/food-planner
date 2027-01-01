import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import kitchen from "@/app/kitchen/kitchen.module.css";
import list from "@/app/recipes/recipes.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { NightCard } from "@/components/NightCard";
import { getDb } from "@/lib/db/client";
import { listNights } from "@/lib/db/nights";
import { listRecipes } from "@/lib/db/recipes";
import { today } from "@/lib/today";
import {
  cardDay,
  isPlanDay,
  rangeLabel,
  readWeek,
  weekDays,
  weeksBeside,
  weekTitle,
} from "@/lib/week";
import styles from "./plan.module.css";
import { plannedMeal, savedWords } from "./said";

export const metadata: Metadata = { title: "Plan" };

export default async function Week({ searchParams }: PageProps<"/plan">) {
  await connection();
  const { week, saved } = await searchParams;
  const now = today();
  const monday = readWeek(week, now);
  const days = weekDays(monday);
  const { before, after } = weeksBeside(monday);
  const title = weekTitle(monday, now);

  const db = getDb();
  const nights = new Map(
    listNights(db, days[0], days[6]).map((night) => [night.date, night]),
  );
  const recipes = new Map(
    listRecipes(
      db,
      undefined,
      [...nights.values()].flatMap((night) => night.plannedRecipeId ?? []),
    ).map((recipe) => [recipe.id, recipe]),
  );
  const recipeOn = (date: string) => {
    const id = nights.get(date)?.plannedRecipeId;
    return id ? recipes.get(id) : undefined;
  };
  // Only a night in the week shown is spoken of.
  const told = days.find((date) => date === saved);

  return (
    <>
      <FarmHeader scene="hills" title={title} animal="cow" />
      <main className={list.page}>
        <Done
          of={`${told} ${JSON.stringify(told && nights.get(told))}`}
          className={kitchen.done}
        >
          {told && savedWords(nights.get(told), recipeOn(told))}
        </Done>
        <nav className={styles.weeks} aria-label="Weeks">
          {before ? (
            <Link href={`/plan?week=${before}`} className={styles.beside}>
              Week before
            </Link>
          ) : (
            <span />
          )}
          <p className={styles.dates}>{rangeLabel(monday, now)}</p>
          {after ? (
            <Link href={`/plan?week=${after}`} className={styles.beside}>
              Week after
            </Link>
          ) : (
            <span />
          )}
        </nav>
        {title !== "This week" && (
          <Link href="/plan" className={`${list.link} ${styles.back}`}>
            Back to this week
          </Link>
        )}
        <ul className={styles.nights}>
          {days.map((date) => {
            const meal = plannedMeal(nights.get(date), recipeOn(date));
            const past = date < now;
            const open = !meal;
            // The first and last weeks run past the days that can be planned.
            const linked = isPlanDay(date) && !(open && past);
            return (
              <li key={date}>
                <NightCard
                  day={cardDay(date)}
                  stickerId={meal?.stickerId}
                  name={
                    meal?.name ?? (linked ? "Pick a dinner" : "Nothing planned")
                  }
                  warning={meal && recipeOn(date)?.warning}
                  tonight={date === now}
                  href={linked ? `/plan/${date}` : undefined}
                />
              </li>
            );
          })}
        </ul>
      </main>
      <BottomNav current="plan" />
    </>
  );
}
