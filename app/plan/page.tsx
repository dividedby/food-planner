import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import kitchen from "@/app/kitchen/kitchen.module.css";
import list from "@/app/recipes/recipes.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { HowDidItGo } from "@/components/HowDidItGo";
import { StickyNote } from "@/components/StickyNote";
import { getDb } from "@/lib/db/client";
import { getHousehold } from "@/lib/db/household";
import { getThaw } from "@/lib/db/list";
import { getNight, listNights, planWas } from "@/lib/db/nights";
import { listRecipes } from "@/lib/db/recipes";
import { monthHref, monthOfWeek } from "@/lib/month";
import { startBy, timeWords } from "@/lib/start-by";
import { today } from "@/lib/today";
import {
  canChange,
  cardDay,
  isPlanDay,
  rangeLabel,
  longDay,
  readWeek,
  weekdayName,
  weekDays,
  weeksBeside,
  weekTitle,
} from "@/lib/week";
import { movePlan, recordMeal } from "./actions";
import { Nights } from "./Nights";
import { PlanTabs } from "./PlanTabs";
import styles from "./plan.module.css";
import {
  emptyWords,
  howDidHeading,
  longDinner,
  plannedMeal,
  savedWords,
  shownMeal,
  thawWords,
  unmovedWords,
} from "./said";

export const metadata: Metadata = { title: "Plan" };

export default async function Week({ searchParams }: PageProps<"/plan">) {
  await connection();
  const { week, saved, from, did, at } = await searchParams;
  const now = today();
  const monday = readWeek(week, now);
  const days = weekDays(monday);
  const { before, after } = weeksBeside(monday);
  const title = weekTitle(monday, now);

  const db = getDb();
  const nights = new Map(
    listNights(db, days[0], days[6]).map((night) => [night.date, night]),
  );
  // Only a night in the week shown is spoken of.
  const told = days.find((date) => date === saved);
  // The night a move left, which can be in another week.
  const left =
    told && typeof from === "string" && isPlanDay(from) && from !== told
      ? getNight(db, from)
      : undefined;
  const recipes = new Map(
    listRecipes(
      db,
      undefined,
      [...nights.values(), ...(left ? [left] : [])].flatMap(
        (night) => night.plannedRecipeId ?? [],
      ),
    ).map((recipe) => [recipe.id, recipe]),
  );
  const recipeFor = (night: ReturnType<typeof getNight>) =>
    night?.plannedRecipeId ? recipes.get(night.plannedRecipeId) : undefined;
  const recipeOn = (date: string) => recipeFor(nights.get(date));
  const holdsToday = days.includes(now);
  // Said above this week's cards, and for tomorrow even when that's next week.
  const thaw = holdsToday ? getThaw(db, now) : undefined;
  // Asked under this week's cards, while tonight isn't recorded.
  const asking = holdsToday && !nights.get(now)?.actualKind;
  const tonight = asking ? recipeOn(now) : undefined;
  const { dinnerTime } = getHousehold(db);

  const words =
    unmovedWords(did) ??
    [
      told && savedWords(nights.get(told), recipeOn(told)),
      left &&
        savedWords(
          left,
          recipeFor(left),
          days.includes(left.date)
            ? weekdayName(left.date)
            : longDay(left.date, now),
        ),
    ]
      .filter(Boolean)
      .join(" ");

  return (
    <>
      <FarmHeader scene="hills" title={title} animal="cow" />
      <main className={list.page}>
        <PlanTabs
          current="week"
          week={
            title === "This week"
              ? "/plan"
              : // The first week starts before the days that can be asked for.
                `/plan?week=${days.find(isPlanDay)}`
          }
          month={monthHref(monthOfWeek(monday, now))}
        />
        <Done
          of={`${did} ${at} ${told} ${JSON.stringify(told && nights.get(told))}`}
          className={kitchen.done}
        >
          {words}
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
        {thaw && (
          <Link href={`/plan/${thaw.date}`} className={styles.thaw}>
            <StickyNote>{thawWords(thaw.thaw, thaw.title)}</StickyNote>
          </Link>
        )}
        <Nights
          key={monday}
          move={movePlan}
          nights={days.map((date) => {
            const night = nights.get(date);
            const recipe = recipeOn(date);
            const { meal, warning } = shownMeal(night, recipe);
            const past = date < now;
            // The first and last weeks run past the days that can be planned.
            const linked = isPlanDay(date);
            const total = longDinner(night, recipe, now);
            return {
              date,
              weekday: weekdayName(date),
              was: isPlanDay(date) ? planWas(db, date) : "open",
              // Dragging goes by the plan.
              planned: Boolean(plannedMeal(night, recipe)),
              fixed: !canChange(date, night, now),
              card: {
                day: cardDay(date),
                stickerId: meal?.stickerId,
                name:
                  meal?.name ?? emptyWords(linked && !past && !night?.locked),
                warning,
                tonight: date === now,
                href: linked ? `/plan/${date}` : undefined,
                locked: night?.locked,
                badge: night?.badge ?? undefined,
                startBy: dinnerTime
                  ? startBy(date, dinnerTime, total)
                  : undefined,
              },
            };
          })}
        />
        {asking && (
          <HowDidItGo
            heading={howDidHeading(now, now)}
            action={recordMeal.bind(null, now)}
            was={planWas(db, now)}
            made={
              tonight && tonight.kind !== "simple"
                ? `${tonight.id} ${tonight.made}`
                : undefined
            }
            elseHref={`/plan/${now}/else`}
          />
        )}
        <Link
          href="/settings/dinner-time"
          className={`${list.link} ${styles.dinner}`}
        >
          {dinnerTime
            ? `Dinner is at ${timeWords(dinnerTime)}`
            : "Set a dinner time"}
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}
