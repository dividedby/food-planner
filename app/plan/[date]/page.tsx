import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import kitchenStyles from "@/app/kitchen/kitchen.module.css";
import list from "@/app/recipes/recipes.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { ChoiceTile } from "@/components/ChoiceTile";
import { FarmHeader } from "@/components/FarmHeader";
import { HowDidItGo } from "@/components/HowDidItGo";
import { MealSticker } from "@/components/MealSticker";
import { BADGES, badgeName } from "@/lib/badges";
import { getDb } from "@/lib/db/client";
import { getGear, getHousehold } from "@/lib/db/household";
import { getKitchen } from "@/lib/db/kitchen";
import { getNight, listNights, planWas } from "@/lib/db/nights";
import { listRecipes, plannedRows } from "@/lib/db/recipes";
import { gearNotes } from "@/lib/gear";
import { toGetNotes } from "@/lib/kitchen/stock";
import { monthHref, monthOf } from "@/lib/month";
import { readFilters, type RecipeRow } from "@/lib/recipes/browse";
import { startBy } from "@/lib/start-by";
import type { StickerId } from "@/lib/stickers";
import { today } from "@/lib/today";
import { canChange, isPlanDay, longDay, moveDays } from "@/lib/week";
import {
  lockNight,
  markNight,
  movePlan,
  planDinner,
  recordMeal,
} from "../actions";
import styles from "../plan.module.css";
import {
  howDidHeading,
  kitchenWords,
  longDinner,
  nightWords,
  plannedMeal,
} from "../said";
import { Notes, Picker, Unchecked, Warning } from "./Picker";
import { Recorded } from "./Recorded";

export const metadata: Metadata = { title: "A night" };

export default async function Night({
  params,
  searchParams,
}: PageProps<"/plan/[date]">) {
  await connection();
  const { date } = await params;
  if (!isPlanDay(date)) notFound();
  const query = await searchParams;
  const now = today();
  const db = getDb();
  const night = getNight(db, date);
  const was = planWas(db, date);
  const recorded = Boolean(night?.actualKind);
  // How it went is asked of tonight and the nights before.
  const asking = date <= now && !recorded;
  // Locks and badges are for nights still to come, and not yet recorded.
  const markable = date >= now && !recorded;
  // A night whose plan can't be changed. A locked one says why.
  const fixed = date < now || recorded || Boolean(night?.locked);
  const why = markable && night?.locked && "This night is locked.";

  const plannedId = night?.plannedRecipeId;
  const kitchen = getKitchen(db);
  // A night that can't be changed has no list to pick from.
  const all = listRecipes(
    db,
    kitchen,
    fixed ? (plannedId ? [plannedId] : []) : undefined,
  );
  // As this night has it, which for a simple meal is what's ticked.
  const planned = plannedRows(db, [night], kitchen).get(date);
  const meal = plannedMeal(night, planned);
  const { dinnerTime } = getHousehold(db);
  const total = longDinner(night, planned, now);
  const badge = night?.badge;
  const gear = getGear(db);
  const { q } = readFilters(query, []);
  // Where a planned night can go, and what's there now.
  const targets = !fixed && meal ? moveTargets(date) : undefined;
  function moveTargets(from: string) {
    const days = moveDays(from);
    const rows = new Map(
      listNights(db, days[0], days.at(-1)!).map((row) => [row.date, row]),
    );
    return days
      .filter((day) => day !== from && canChange(day, rows.get(day), now))
      .map((day) => {
        const row = rows.get(day);
        const there = plannedMeal(
          row,
          all.find((recipe) => recipe.id === row?.plannedRecipeId),
        );
        return {
          date: day,
          was: planWas(db, day),
          words: there ? `Swap with ${there.name}` : "Open",
        };
      });
  }
  const action = planDinner.bind(null, date);
  const wasField = <input type="hidden" name="was" value={was} />;

  const marks = markable && (
    <>
      <details open={Boolean(badge)}>
        <summary className={kitchenStyles.summary}>Special night</summary>
        <SpecialNight date={date} badge={badge} />
      </details>
      <form
        key={`lock ${night?.locked}`}
        action={lockNight.bind(null, date)}
        autoComplete="off"
        className={list.form}
      >
        <button
          type="submit"
          name="locked"
          value={night?.locked ? "no" : "yes"}
          className={list.secondary}
        >
          {night?.locked ? "Unlock this night" : "Lock this night"}
        </button>
      </form>
    </>
  );

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={list.page}>
        <h1 className={styles.title}>
          <span className={styles.heading}>
            {longDay(date, now)}
            {badge && (
              <MealSticker id={badge} size="small" label={badgeName(badge)} />
            )}
          </span>
          {date === now && <span className={styles.tonight}> Tonight</span>}
        </h1>
        <Done
          of={`${query.did} ${query.at} ${was}`}
          className={kitchenStyles.done}
        >
          {nightWords(query.did, date, night, {
            recipe: planned,
            to: query.to,
            today: now,
          }) ?? kitchenWords(query.kitchen, query.kept, query.unchecked)}
        </Done>

        {recorded ? (
          <Recorded night={night!} planned={planned} was={was} today={now} />
        ) : (
          <Unchecked db={db} />
        )}

        {!recorded && meal && (
          <div className={`${list.block} ${styles.planned}`}>
            <MealSticker id={meal.stickerId} size="large" />
            <div className={list.name}>
              <h2>{meal.name}</h2>
              {planned && (
                <>
                  <Warning recipe={planned} />
                  {total &&
                    (dinnerTime ? (
                      <span className={styles.startBy}>
                        {startBy(date, dinnerTime, total)}
                      </span>
                    ) : (
                      <Link href="/settings/dinner-time" className={list.link}>
                        Set a dinner time to see when to start
                      </Link>
                    ))}
                  {date >= now && <Needs recipe={planned} />}
                  <Notes notes={gearNotes(gear, planned.categories)} />
                  {planned.kind === "simple" && !fixed && (
                    <Link
                      href={`/plan/${date}/simple/${planned.id}`}
                      className={list.link}
                    >
                      Change number and extras
                    </Link>
                  )}
                  <Link href={`/recipes/${planned.id}`} className={list.link}>
                    {planned.kind === "simple"
                      ? "See the meal"
                      : "See the recipe"}
                  </Link>
                </>
              )}
            </div>
          </div>
        )}

        {asking && (
          <HowDidItGo
            heading={howDidHeading(date, now)}
            action={recordMeal.bind(null, date)}
            was={was}
            made={planned && `${planned.id} ${planned.made}`}
            elseHref={`/plan/${date}/else`}
          />
        )}

        {fixed ? (
          <>
            {why && <p className={list.block}>{why}</p>}
            {marks}
          </>
        ) : (
          <>
            {/* Made anew when the plan changes, and never refilled on Back:
                an old `was` beside new buttons would refuse a good tap. */}
            <form
              key={was}
              action={action}
              autoComplete="off"
              className={list.form}
            >
              {wasField}
              <div className={list.three}>
                <ChoiceTile
                  stickerId="leftovers"
                  label="Leftovers"
                  name="kind"
                  value="leftovers"
                  selected={night?.plannedKind === "leftovers"}
                />
                <ChoiceTile
                  stickerId="ate-out"
                  label="Eating out"
                  name="kind"
                  value="eating-out"
                  selected={night?.plannedKind === "eating-out"}
                />
                <ChoiceTile
                  stickerId="something-else"
                  label="Something simple"
                  href={`/plan/${date}/simple`}
                />
              </div>
              {meal && (
                <button
                  type="submit"
                  name="kind"
                  value="clear"
                  className={list.secondary}
                >
                  Clear this night
                </button>
              )}
            </form>

            {targets && (
              <details className={kitchenStyles.block}>
                <summary className={kitchenStyles.summary}>
                  Move to another night
                </summary>
                {targets.length ? (
                  <form
                    key={`${was} ${JSON.stringify(targets)}`}
                    action={movePlan.bind(null, date)}
                    autoComplete="off"
                    className={styles.targets}
                  >
                    {wasField}
                    {targets.map((target) => (
                      <button
                        key={target.date}
                        type="submit"
                        name="to"
                        value={`${target.date} ${target.was}`}
                        className={`${list.secondary} ${styles.target}`}
                      >
                        {longDay(target.date, now)}
                        <small>{target.words}</small>
                      </button>
                    ))}
                  </form>
                ) : (
                  <p>There’s no night to move it to.</p>
                )}
              </details>
            )}
            {marks}

            <section className={list.block} aria-labelledby="pick">
              <h2 id="pick">
                {night?.plannedKind === "dinner"
                  ? "Pick another dinner"
                  : "Pick a dinner"}
              </h2>
              <Picker
                page={`/plan/${date}`}
                q={q}
                all={all}
                grouped={Boolean(kitchen)}
                gear={gear}
                plannedId={plannedId}
                action={action}
                was={was}
                simple={(id) => `/plan/${date}/simple/${id}`}
              />
            </section>
          </>
        )}

        <Link href={`/plan?week=${date}`} className={list.link}>
          Back to the week
        </Link>
        <Link href={monthHref(monthOf(date))} className={list.link}>
          See the month
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}

/** The badges for a special night, with the one it has pressed. */
function SpecialNight({
  date,
  badge,
}: {
  date: string;
  badge?: StickerId | null;
}) {
  return (
    <form
      key={`badge ${badge}`}
      action={markNight.bind(null, date)}
      autoComplete="off"
      className={list.form}
    >
      <div className={styles.badges}>
        {Object.entries(BADGES).map(([id, words]) => (
          <ChoiceTile
            key={id}
            stickerId={id as StickerId}
            label={words}
            name="badge"
            value={id}
            selected={badge === id}
          />
        ))}
      </div>
      {badge && (
        <button type="submit" name="badge" value="" className={list.secondary}>
          Not special
        </button>
      )}
    </form>
  );
}

/** What the planned dinner is short of, while the kitchen has anything in it. */
function Needs({ recipe: { stock } }: { recipe: RecipeRow }) {
  if (!stock) return null;
  const notes = toGetNotes(stock);
  if (notes.length) return <Notes notes={notes} />;
  // A recipe with no lines to go by is in "rest", and nothing is known of it.
  return stock.group === "everything" ? (
    <small className={list.stock}>We have everything.</small>
  ) : null;
}
