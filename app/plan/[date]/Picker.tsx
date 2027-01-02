// The saved recipes as rows to tap, on a night's page and under "Made something
// else".

import Link from "next/link";
import list from "@/app/recipes/recipes.module.css";
import warnings from "@/app/recipes/warnings.module.css";
import { MealSticker } from "@/components/MealSticker";
import { checkRecipe } from "@/lib/allergy/check";
import { notChecked } from "@/lib/allergy/words";
import type { Db } from "@/lib/db/client";
import { getAllergies, getFoodsToAvoid, getGear } from "@/lib/db/household";
import { gearNotes } from "@/lib/gear";
import { toGetNotes } from "@/lib/kitchen/stock";
import {
  filterRecipes,
  groupRecipes,
  type RecipeRow,
} from "@/lib/recipes/browse";
import styles from "../plan.module.css";

/** Foods on our list Picnic can't check for, said once and not on every row. */
export function Unchecked({ db }: { db: Db }) {
  const { unknownRules } = checkRecipe(
    { title: "", body: { ingredients: [], steps: [] } },
    { allergies: getAllergies(db), avoid: getFoodsToAvoid(db) },
  );
  return unknownRules.map((key) => (
    <p key={key} className={warnings.summary}>
      {notChecked(key)}
    </p>
  ));
}

/** The search, and under it each recipe as a button in a form for `action`. */
export function Picker({
  page,
  q,
  all,
  grouped,
  gear,
  plannedId,
  action,
  was,
  simple,
}: {
  /** The page's own address, which the search goes back to */
  page: string;
  q?: string;
  all: RecipeRow[];
  /** Whether there's a kitchen to group by */
  grouped: boolean;
  gear: ReturnType<typeof getGear>;
  plannedId?: number | null;
  action: (data: FormData) => Promise<void>;
  /** The night's plan as the page shows it */
  was: string;
  /** Where a simple meal's row goes, to ask how many and which extras */
  simple: (id: number) => string;
}) {
  const shown = filterRecipes(all, { q });
  return (
    <>
      <form
        key={`search ${q}`}
        action={page}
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
        <Link href={page} className={list.link}>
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
          <input type="hidden" name="was" value={was} />
          {grouped ? (
            groupRecipes(shown).map(({ group, heading, rows }) => (
              <div key={group}>
                <h3 className={styles.group}>{heading}</h3>
                <Choices
                  rows={rows}
                  gear={gear}
                  plannedId={plannedId}
                  simple={simple}
                  toGet={group === "few"}
                />
              </div>
            ))
          ) : (
            <Choices
              rows={shown}
              gear={gear}
              plannedId={plannedId}
              simple={simple}
            />
          )}
        </form>
      )}
    </>
  );
}

/**
 * Each recipe as a button that picks it, and each simple meal as a link to its
 * screen. `toGet` adds what it's short of.
 */
function Choices({
  rows,
  gear,
  plannedId,
  simple,
  toGet,
}: {
  rows: RecipeRow[];
  gear: ReturnType<typeof getGear>;
  plannedId?: number | null;
  simple: (id: number) => string;
  toGet?: boolean;
}) {
  const row = `${list.row} ${styles.choice}`;
  const inside = (recipe: RecipeRow) => (
    <>
      <MealSticker id={recipe.sticker ?? "something-else"} size={42} />
      <span className={list.name}>
        <b>{recipe.title}</b>
        {recipe.kind === "simple" && <small>A simple meal</small>}
        {recipe.id === plannedId && <small>Planned</small>}
        <Warning recipe={recipe} />
        {toGet && recipe.stock && <Notes notes={toGetNotes(recipe.stock)} />}
        <Notes notes={gearNotes(gear, recipe.categories)} />
      </span>
    </>
  );
  return (
    <ul className={list.list}>
      {rows.map((recipe) => (
        <li key={recipe.id}>
          {recipe.kind === "simple" ? (
            <Link href={simple(recipe.id)} className={row}>
              {inside(recipe)}
            </Link>
          ) : (
            <button
              type="submit"
              name="recipe"
              value={`${recipe.id} ${recipe.made}`}
              className={row}
            >
              {inside(recipe)}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function Warning({ recipe: { warning } }: { recipe: RecipeRow }) {
  if (!warning) return null;
  return (
    <small
      className={`${warnings.note} ${warning.allergy ? warnings.allergy : ""}`}
    >
      {warning.text}
    </small>
  );
}

export function Notes({ notes }: { notes: string[] }) {
  return notes.map((note) => (
    <small key={note} className={list.stock}>
      {note}
    </small>
  ));
}
