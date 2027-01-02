import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { MealSticker } from "@/components/MealSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { checkRecipe } from "@/lib/allergy/check";
import { notChecked } from "@/lib/allergy/words";
import { listCategories } from "@/lib/db/categories";
import { getDb } from "@/lib/db/client";
import { getAllergies, getFoodsToAvoid } from "@/lib/db/household";
import { getKitchen } from "@/lib/db/kitchen";
import { listRecipes, listSources } from "@/lib/db/recipes";
import { toGetNotes } from "@/lib/kitchen/stock";
import { RATINGS } from "@/lib/rating";
import {
  filterRecipes,
  groupRecipes,
  readFilters,
  type RecipeRow,
} from "@/lib/recipes/browse";
import { categoryNames, type Category } from "@/lib/recipes/categories";
import styles from "./recipes.module.css";
import warnings from "./warnings.module.css";

export const metadata: Metadata = { title: "Recipes" };

export default async function Recipes({ searchParams }: PageProps<"/recipes">) {
  await connection();
  const db = getDb();
  const categories = listCategories(db);
  const filters = readFilters(await searchParams, categories);
  const kitchen = getKitchen(db);
  const all = listRecipes(db, kitchen);
  const shown = filterRecipes(all, filters);
  const filtered = Object.keys(filters).length > 0;
  const rated = all.some((recipe) => recipe.rating);
  const isSimple = (recipe: RecipeRow) => recipe.kind === "simple";
  const recipes = shown.filter((recipe) => !isSimple(recipe));
  const meals = shown.filter(isSimple);
  // Their section comes with the first one. Until then there's only the link.
  const hasMeals = all.some(isSimple);
  const addMeal = (
    <Link href="/recipes/simple/new" className={styles.link}>
      Add a simple meal
    </Link>
  );
  // Said once here, not on every row.
  const { unknownRules } = checkRecipe(
    { title: "", body: { ingredients: [], steps: [] } },
    { allergies: getAllergies(db), avoid: getFoodsToAvoid(db) },
  );

  return (
    <>
      <FarmHeader scene="hills" title="Recipes" animal="cow" />
      <main className={styles.page}>
        {/* The key resets the fields when a link changes the search. */}
        <form
          key={JSON.stringify(filters)}
          action="/recipes"
          className={styles.block}
          role="search"
        >
          <div className={styles.search}>
            <input
              type="search"
              name="q"
              aria-label="Search recipes"
              placeholder="Search recipes"
              maxLength={200}
              defaultValue={filters.q}
              className={styles.input}
            />
            <button type="submit" className={styles.secondary}>
              Search
            </button>
          </div>
          <details
            open={Boolean(
              filters.category || filters.sourceId || filters.rating,
            )}
          >
            <summary className={styles.summary}>Filters</summary>
            <div className={styles.filters}>
              <Filter
                name="category"
                label="Category"
                value={filters.category}
                options={categories
                  .filter((category) => !category.removed)
                  .map(({ id, label }) => [id, label])}
              />
              <Filter
                name="source"
                label="Source"
                value={filters.sourceId}
                options={listSources(db).map((source) => [
                  String(source.id),
                  source.name,
                ])}
              />
              {rated && (
                <Filter
                  name="rating"
                  label="Rating"
                  value={filters.rating}
                  options={Object.entries(RATINGS).map(([id, { word }]) => [
                    id,
                    word,
                  ])}
                />
              )}
              <button type="submit" className={styles.secondary}>
                Show these
              </button>
            </div>
          </details>
          {filtered && (
            <Link href="/recipes" className={styles.link}>
              Clear the search
            </Link>
          )}
        </form>

        {unknownRules.map((key) => (
          <p key={key} className={warnings.summary}>
            {notChecked(key)}
          </p>
        ))}

        {recipes.length === 0 ? (
          // Not said of a search that found a simple meal.
          !(filtered && meals.length) && (
            <p className={styles.block}>
              {filtered && all.length
                ? "No recipes match."
                : "No recipes yet. Add one you love."}
            </p>
          )
        ) : kitchen ? (
          groupRecipes(recipes).map(({ group, heading, rows }) => (
            <section
              key={group}
              className={styles.block}
              aria-labelledby={group}
            >
              <h2 id={group}>{heading}</h2>
              <Rows rows={rows} categories={categories} />
            </section>
          ))
        ) : (
          <div className={styles.block}>
            <Rows rows={recipes} categories={categories} />
          </div>
        )}

        {hasMeals && (
          <section className={styles.block} aria-labelledby="simple">
            <h2 id="simple">Simple meals</h2>
            {meals.length > 0 ? (
              <Rows rows={meals} categories={categories} />
            ) : (
              <p>No simple meals match.</p>
            )}
            {addMeal}
          </section>
        )}

        <PrimaryButton href="/recipes/new">Add a recipe</PrimaryButton>
        {!hasMeals && addMeal}
        {!kitchen && (
          <Link href="/kitchen/start" className={warnings.link}>
            Fill your kitchen to see what you have
          </Link>
        )}
        <Link href="/settings/food-rules" className={warnings.link}>
          Allergies and foods to avoid
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}

/** One that needs only a thing or two says what it's short of. */
function Rows({
  rows,
  categories,
}: {
  rows: RecipeRow[];
  categories: Category[];
}) {
  return (
    <ul className={styles.list}>
      {rows.map((recipe) => (
        <li key={recipe.id}>
          <Link href={`/recipes/${recipe.id}`} className={styles.row}>
            <MealSticker id={recipe.sticker ?? "something-else"} size={42} />
            <span className={styles.name}>
              <b>{recipe.title}</b>
              <small>
                {[
                  categoryNames(recipe.categories, categories),
                  recipe.source?.name,
                  recipe.rating && RATINGS[recipe.rating].word,
                ]
                  .filter(Boolean)
                  .join(", ")}
              </small>
              {recipe.warning && (
                <small
                  className={`${warnings.note} ${recipe.warning.allergy ? warnings.allergy : ""}`}
                >
                  {recipe.warning.text}
                </small>
              )}
              {recipe.stock?.group === "few" &&
                toGetNotes(recipe.stock).map((note) => (
                  <small key={note} className={styles.stock}>
                    {note}
                  </small>
                ))}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Filter({
  name,
  label,
  value,
  options,
}: {
  name: string;
  label: string;
  value?: string | number;
  options: [string, string][];
}) {
  return (
    <label className={styles.field}>
      {label}
      <select name={name} defaultValue={value} className={styles.input}>
        <option value="">Any</option>
        {options.map(([id, text]) => (
          <option key={id} value={id}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
