import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import kitchenStyles from "@/app/kitchen/kitchen.module.css";
import list from "@/app/recipes/recipes.module.css";
import warnings from "@/app/recipes/warnings.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { ChoiceTile } from "@/components/ChoiceTile";
import { FarmHeader } from "@/components/FarmHeader";
import { MealSticker } from "@/components/MealSticker";
import { checkRecipe } from "@/lib/allergy/check";
import { notChecked } from "@/lib/allergy/words";
import { BADGES, badgeName } from "@/lib/badges";
import { getDb } from "@/lib/db/client";
import {
  getAllergies,
  getFoodsToAvoid,
  getGear,
  getHousehold,
} from "@/lib/db/household";
import { getKitchen } from "@/lib/db/kitchen";
import { getNight, listNights, planWas } from "@/lib/db/nights";
import { listRecipes } from "@/lib/db/recipes";
import { gearNotes } from "@/lib/gear";
import { toGetNotes } from "@/lib/kitchen/stock";
import { monthHref, monthOf } from "@/lib/month";
import {
  filterRecipes,
  groupRecipes,
  readFilters,
  type RecipeRow,
} from "@/lib/recipes/browse";
import { startBy } from "@/lib/start-by";
import type { StickerId } from "@/lib/stickers";
import { today } from "@/lib/today";
import { canChange, isPlanDay, longDay, moveDays } from "@/lib/week";
import { lockNight, markNight, movePlan, planDinner } from "../actions";
import styles from "../plan.module.css";
import { longDinner, nightWords, plannedMeal } from "../said";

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
  // Locks and badges are for nights still to come, and not yet recorded.
  const markable = date >= now && !night?.actualKind;
  const fixed =
    (date < now && "This night has passed.") ||
    (night?.actualKind && "This night is already recorded.") ||
    (night?.locked && "This night is locked.");

  const plannedId = night?.plannedRecipeId;
  const kitchen = getKitchen(db);
  // A night that can't be changed has no list to pick from.
  const all = listRecipes(
    db,
    kitchen,
    fixed ? (plannedId ? [plannedId] : []) : undefined,
  );
  const planned = all.find((recipe) => recipe.id === plannedId);
  const meal = plannedMeal(night, planned);
  const { dinnerTime } = getHousehold(db);
  const total = longDinner(night, planned, now);
  const badge = night?.badge;
  const gear = getGear(db);
  const { q } = readFilters(query, []);
  const shown = filterRecipes(all, { q });
  // As on the Recipes list: said once, not on every row.
  const { unknownRules } = checkRecipe(
    { title: "", body: { ingredients: [], steps: [] } },
    { allergies: getAllergies(db), avoid: getFoodsToAvoid(db) },
  );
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
          {nightWords(query.did, date, night)}
        </Done>

        {unknownRules.map((key) => (
          <p key={key} className={warnings.summary}>
            {notChecked(key)}
          </p>
        ))}

        {meal && (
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
                  <Link href={`/recipes/${planned.id}`} className={list.link}>
                    See the recipe
                  </Link>
                </>
              )}
            </div>
          </div>
        )}

        {fixed ? (
          <>
            <p className={list.block}>{fixed}</p>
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
              <div className={list.two}>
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
              <form
                key={`search ${q}`}
                action={`/plan/${date}`}
                className={list.search}
                role="search"
              >
                <input
                  type="search"
                  name="q"
                  aria-label="Search recipes"
                  placeholder="Search recipes"
                  maxLength={200}
                  defaultValue={q}
                  className={list.input}
                />
                <button type="submit" className={list.secondary}>
                  Search
                </button>
              </form>
              {q && (
                <Link href={`/plan/${date}`} className={list.link}>
                  Clear the search
                </Link>
              )}
              {all.length === 0 ? (
                <>
                  <p>No recipes yet. Add one you love.</p>
                  <Link href="/recipes/new" className={list.link}>
                    Add a recipe
                  </Link>
                </>
              ) : shown.length === 0 ? (
                <p>No recipes match.</p>
              ) : (
                <form key={was} action={action} autoComplete="off">
                  {wasField}
                  {kitchen ? (
                    groupRecipes(shown).map(({ group, heading, rows }) => (
                      <div key={group}>
                        <h3 className={styles.group}>{heading}</h3>
                        <Choices
                          rows={rows}
                          gear={gear}
                          plannedId={plannedId}
                          toGet={group === "few"}
                        />
                      </div>
                    ))
                  ) : (
                    <Choices rows={shown} gear={gear} plannedId={plannedId} />
                  )}
                </form>
              )}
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

/** Each recipe as a button that plans it. `toGet` adds what it's short of. */
function Choices({
  rows,
  gear,
  plannedId,
  toGet,
}: {
  rows: RecipeRow[];
  gear: ReturnType<typeof getGear>;
  plannedId?: number | null;
  toGet?: boolean;
}) {
  return (
    <ul className={list.list}>
      {rows.map((recipe) => (
        <li key={recipe.id}>
          <button
            type="submit"
            name="recipe"
            value={`${recipe.id} ${recipe.made}`}
            className={`${list.row} ${styles.choice}`}
          >
            <MealSticker id={recipe.sticker ?? "something-else"} size={42} />
            <span className={list.name}>
              <b>{recipe.title}</b>
              {recipe.id === plannedId && <small>Planned</small>}
              <Warning recipe={recipe} />
              {toGet && recipe.stock && (
                <Notes notes={toGetNotes(recipe.stock)} />
              )}
              <Notes notes={gearNotes(gear, recipe.categories)} />
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function Warning({ recipe: { warning } }: { recipe: RecipeRow }) {
  if (!warning) return null;
  return (
    <small
      className={`${warnings.note} ${warning.allergy ? warnings.allergy : ""}`}
    >
      {warning.text}
    </small>
  );
}

function Notes({ notes }: { notes: string[] }) {
  return notes.map((note) => (
    <small key={note} className={list.stock}>
      {note}
    </small>
  ));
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
