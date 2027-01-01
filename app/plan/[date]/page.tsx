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
import { getDb } from "@/lib/db/client";
import { getAllergies, getFoodsToAvoid, getGear } from "@/lib/db/household";
import { getKitchen } from "@/lib/db/kitchen";
import { getNight, planWas } from "@/lib/db/nights";
import { listRecipes } from "@/lib/db/recipes";
import { gearNotes } from "@/lib/gear";
import { toGetNotes } from "@/lib/kitchen/stock";
import {
  filterRecipes,
  groupRecipes,
  readFilters,
  type RecipeRow,
} from "@/lib/recipes/browse";
import { today } from "@/lib/today";
import { isPlanDay, longDay } from "@/lib/week";
import { planDinner } from "../actions";
import styles from "../plan.module.css";
import { plannedMeal, refusedWords } from "../said";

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
  const fixed =
    (date < now && "This night has passed.") ||
    (night?.locked && "This night is locked.") ||
    (night?.actualKind && "This night is already recorded.");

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
  const gear = getGear(db);
  const { q } = readFilters(query, []);
  const shown = filterRecipes(all, { q });
  // As on the Recipes list: said once, not on every row.
  const { unknownRules } = checkRecipe(
    { title: "", body: { ingredients: [], steps: [] } },
    { allergies: getAllergies(db), avoid: getFoodsToAvoid(db) },
  );
  const action = planDinner.bind(null, date);
  const wasField = <input type="hidden" name="was" value={was} />;

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={list.page}>
        <h1 className={styles.title}>
          {longDay(date, now)}
          {date === now && <span className={styles.tonight}> Tonight</span>}
        </h1>
        <Done of={`${query.did} ${was}`} className={kitchenStyles.done}>
          {refusedWords(query.did)}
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
          <p className={list.block}>{fixed}</p>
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
      </main>
      <BottomNav current="plan" />
    </>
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
