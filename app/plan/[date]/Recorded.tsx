// A night's page once it's recorded: what happened, its answers, the dinner we
// didn't get to, and undo.

import Link from "next/link";
import kitchen from "@/app/kitchen/kitchen.module.css";
import { OurChanges } from "@/app/recipes/[id]/OurChanges";
import list from "@/app/recipes/recipes.module.css";
import { Hearts } from "@/components/Hearts";
import { MealSticker } from "@/components/MealSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StickyNote } from "@/components/StickyNote";
import { getDb } from "@/lib/db/client";
import { getLeft } from "@/lib/db/left";
import {
  nextOpenNight,
  opensOnUndo,
  undoWas,
  type getNight,
} from "@/lib/db/nights";
import { getRecipe, nightChanges } from "@/lib/db/recipes";
import { RATINGS } from "@/lib/rating";
import type { RecipeRow } from "@/lib/recipes/browse";
import { duration } from "@/lib/recipes/categories";
import { answerDinner, undoNight } from "../actions";
import styles from "../plan.module.css";
import {
  EASE,
  nearDay,
  notAsPlanned,
  plannedMeal,
  recordedMeal,
} from "../said";

export function Recorded({
  night,
  planned,
  was,
  today,
}: {
  night: NonNullable<ReturnType<typeof getNight>>;
  /** The planned recipe, left out once it's deleted */
  planned: RecipeRow | undefined;
  /** The plan as `planWas` gives it */
  was: string;
  today: string;
}) {
  const { date, rating, ease, tookMinutes, notes } = night;
  const happened = recordedMeal(night)!;
  const plan = plannedMeal(night, planned);
  const answered = Boolean(rating || ease || tookMinutes || notes);
  // A dinner we didn't make, while its recipe is still saved.
  const missed =
    night.plannedKind === "dinner" && night.actualKind !== "made-it"
      ? planned
      : undefined;
  const to =
    missed && !night.displaced
      ? nextOpenNight(getDb(), date, today)
      : undefined;
  // One of our recipes that was cooked, while it's still saved.
  const cooked = night.actualMeal && night.actualRecipeId;
  const recipe = cooked ? getRecipe(getDb(), cooked) : undefined;
  const toAsk = Boolean(getLeft(getDb(), date, {}, today)?.rows.length);

  return (
    <>
      <div className={`${list.block} ${styles.planned}`}>
        <MealSticker id={happened.stickerId} size="large" />
        <div className={list.name}>
          <h2>{happened.name}</h2>
          {notAsPlanned(night) && <span>Planned: {plan!.name}</span>}
          {night.actualRecipeId && (
            <Link
              href={`/recipes/${night.actualRecipeId}`}
              className={list.link}
            >
              See the recipe
            </Link>
          )}
          {toAsk && (
            <Link href={`/plan/${date}/left`} className={list.link}>
              Update the kitchen
            </Link>
          )}
        </div>
      </div>

      {answered && (
        <div className={list.block}>
          {rating && (
            <p className={styles.rated}>
              <b>{RATINGS[rating].word}</b>
              <Hearts count={RATINGS[rating].hearts} />
            </p>
          )}
          {ease && <p>{EASE[ease].said}</p>}
          {tookMinutes && <p>Took us {duration(tookMinutes)}</p>}
          {notes && (
            <StickyNote>
              <span className={styles.note}>{notes}</span>
            </StickyNote>
          )}
        </div>
      )}
      <PrimaryButton href={`/plan/${date}/rate`}>
        {answered ? "Change the rating" : "Rate it"}
      </PrimaryButton>

      {/* A simple meal has no changes, also once it has steps. */}
      {recipe && !night.actualMeal!.simple && (
        <OurChanges
          recipeId={recipe.id}
          made={recipe.createdAt.getTime()}
          changes={nightChanges(getDb(), night)}
          heading="What did we change?"
        >
          <Link
            href={`/recipes/${recipe.id}/change?night=${date}`}
            className={list.link}
          >
            Add a change
          </Link>
        </OurChanges>
      )}

      {missed && !night.displaced && (
        <section className={list.block} aria-labelledby="missed">
          <h2 id="missed">You didn’t get to {missed.title}.</h2>
          {!to && <p>No open night in the next two weeks.</p>}
          <form
            key={`${was} ${to}`}
            action={answerDinner.bind(null, date)}
            autoComplete="off"
            className={list.form}
          >
            <input type="hidden" name="was" value={was} />
            {to && (
              <button
                type="submit"
                name="to"
                value={to}
                className={list.secondary}
              >
                Make it {nearDay(to, today)}
              </button>
            )}
            <button
              type="submit"
              name="drop"
              value="yes"
              className={list.secondary}
            >
              Drop it
            </button>
          </form>
        </section>
      )}

      <details className={kitchen.block}>
        <summary className={kitchen.summary}>That’s not what happened</summary>
        <form
          key={undoWas(night)}
          action={undoNight.bind(null, date)}
          autoComplete="off"
          className={styles.targets}
        >
          <input type="hidden" name="was" value={undoWas(night)} />
          <p>
            This takes back what we said happened
            {answered ? ", and our answers about it go too." : "."}
            {night.actualMeal && " The kitchen stays as it is."}
            {missed &&
              night.displaced === "moved" &&
              ` ${missed.title} stays on the night you moved it to.`}
            {opensOnUndo(night, today) &&
              " Its planned recipe was deleted, so the night will be open."}
          </p>
          <button type="submit" className={list.secondary}>
            Undo it
          </button>
        </form>
      </details>
    </>
  );
}
