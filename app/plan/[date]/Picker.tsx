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
}) {
  // No night takes a simple meal yet.
  const choices = all.filter((recipe) => recipe.kind !== "simple");
  const shown = filterRecipes(choices, { q });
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
      {choices.length === 0 ? (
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
                  toGet={group === "few"}
                />
              </div>
            ))
          ) : (
            <Choices rows={shown} gear={gear} plannedId={plannedId} />
          )}
        </form>
      )}
    </>
  );
}

/** Each recipe as a button that picks it. `toGet` adds what it's short of. */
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
