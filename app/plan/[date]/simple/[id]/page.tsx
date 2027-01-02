import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import kitchenStyles from "@/app/kitchen/kitchen.module.css";
import { findRecipe } from "@/app/recipes/[id]/find";
import list from "@/app/recipes/recipes.module.css";
import warnings from "@/app/recipes/warnings.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { EatingPicker } from "@/components/EatingPicker";
import { FarmHeader } from "@/components/FarmHeader";
import { MealSticker } from "@/components/MealSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { TickRow } from "@/components/TickRow";
import { checkRecipe } from "@/lib/allergy/check";
import { lineNotes, summarise } from "@/lib/allergy/words";
import { getDb } from "@/lib/db/client";
import {
  getAllergies,
  getFoodsToAvoid,
  getHousehold,
} from "@/lib/db/household";
import { getKitchen } from "@/lib/db/kitchen";
import { getNight, planWas } from "@/lib/db/nights";
import { simpleWas } from "@/lib/db/recipes";
import { getFood, parseIngredient } from "@/lib/ingredients";
import { lineStock, stockNotes } from "@/lib/kitchen/stock";
import { NOT_CHANGED } from "@/lib/recipes/categories";
import { cleanPicks, isEating, picksFor } from "@/lib/recipes/simple";
import { sizedLine } from "@/lib/recipes/size";
import { today } from "@/lib/today";
import { isPlanDay, longDay } from "@/lib/week";
import { planSimple } from "../../../actions";
import styles from "../../../plan.module.css";
import { nearDay } from "../../../said";

export const metadata: Metadata = { title: "A simple meal" };

const WHY: Record<string, string> = {
  stale:
    "This night changed since this page was opened, so nothing was saved. This is the latest.",
  meal: "This meal changed since this page was opened, so nothing was saved. This is the latest.",
  number: "Pick a number from 1 to 24, or Skip.",
};

/**
 * How many are eating a simple meal and which extras: to plan it for a night,
 * or, with `?made=1`, to record one that was made. The address holds what's
 * picked after a tap on a number. Before that it's the night's own picks, else
 * the last ones.
 */
export default async function SimplePicks({
  params,
  searchParams,
}: PageProps<"/plan/[date]/simple/[id]">) {
  const { date, id } = await params;
  await connection();
  if (!isPlanDay(date)) notFound();
  const recipe = await findRecipe(Promise.resolve({ id }));
  const query = await searchParams;
  const record = query.made === "1";
  const now = today();
  const db = getDb();
  const night = getNight(db, date);
  const closed = record
    ? date > now || night?.actualKind
    : date < now || night?.locked || night?.actualKind;
  if (recipe.kind !== "simple" || closed) redirect(`/plan/${date}`);

  const { title, original: body, extraLines } = recipe;
  const stored =
    night?.plannedRecipeId === recipe.id && picksFor(night.plannedPicks, recipe)
      ? night.plannedPicks
      : recipe.lastPicks;
  const asked = typeof query.for === "string" ? query.for : undefined;
  const usual = getHousehold(db).servings;
  const picks = cleanPicks(
    asked === undefined
      ? (stored ?? { eating: usual, extras: [] })
      : { eating: Number(asked), extras: [query.x ?? []].flat() },
    extraLines,
  );
  const { eating } = picks;
  // Skip is only shown as picked once someone has picked it.
  const skipped =
    asked === undefined
      ? Boolean(stored) && !isEating(stored!.eating)
      : asked === "skip";
  const ticked = new Set(picks.extras);

  const rules = {
    allergies: getAllergies(db),
    avoid: getFoodsToAvoid(db),
  };
  // Every food, ticked or not.
  const result = checkRecipe({ title, body }, rules);
  const notes = lineNotes(result, rules, body);
  const summary = summarise(result, rules, body);
  const kitchen = getKitchen(db);
  const extras = new Set(extraLines);
  const was = planWas(db, date);

  const rows = (extra: boolean) => {
    const lines = body.ingredients.filter(({ id }) => extras.has(id) === extra);
    return (
      <ul className={list.lines}>
        {lines.map((line) => {
          const size = eating ? { for: eating } : undefined;
          const { text, status, halfEgg } = sizedLine(line, 1, size);
          const parsed = parseIngredient(line.text);
          const food = parsed.foods.flatMap(
            ({ foodId }) => (foodId && getFood(foodId)) || [],
          )[0];
          const found = kitchen && lineStock(kitchen, text);
          const stock = found && found.state !== "check" ? found : undefined;
          return (
            <TickRow
              key={line.id}
              sticker={food?.sticker}
              state={stock?.state}
              tick={
                extra
                  ? {
                      name: "extra",
                      value: line.id,
                      checked: ticked.has(line.id),
                    }
                  : undefined
              }
            >
              <span>
                {text}
                {!eating && parsed.quantity && <small> each</small>}
              </span>
              {(notes.get(line.id) ?? []).map((note) => (
                <small
                  key={note.text}
                  className={`${warnings.note} ${note.allergy ? warnings.allergy : ""}`}
                >
                  {note.text}
                </small>
              ))}
              {status === "not-changed" && (
                <small className={warnings.note}>{NOT_CHANGED}</small>
              )}
              {halfEgg && (
                <small className={warnings.note}>
                  Beat an egg and use half.
                </small>
              )}
              {(stock ? stockNotes(stock) : []).map((note) => (
                <small key={note} className={list.stock}>
                  {note}
                </small>
              ))}
            </TickRow>
          );
        })}
      </ul>
    );
  };

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={list.page}>
        <h1 className={styles.title}>
          {longDay(date, now)}
          {date === now && <span className={styles.tonight}> Tonight</span>}
        </h1>
        <Done of={`${query.did} ${query.at}`} className={kitchenStyles.done}>
          {WHY[String(query.did)]}
        </Done>
        <form
          // Made anew with each answer, and never refilled on Back.
          key={JSON.stringify([was, eating, skipped, picks.extras, query.at])}
          action={planSimple.bind(null, date, record ? "record" : "plan")}
          autoComplete="off"
          className={list.form}
        >
          <input
            type="hidden"
            name="recipe"
            value={`${recipe.id} ${recipe.createdAt.getTime()}`}
          />
          <input type="hidden" name="was" value={was} />
          {/* The meal as shown, and what tells a second send from a new one */}
          <input type="hidden" name="meal" value={simpleWas(recipe)} />
          <input type="hidden" name="token" value={randomUUID()} />
          <div className={list.block}>
            <div className={list.title}>
              <MealSticker
                id={recipe.sticker ?? "something-else"}
                size="large"
              />
              <div>
                <h2>{title}</h2>
                <small>A simple meal</small>
              </div>
            </div>
            {summary.length > 0 && (
              <section
                className={warnings.summary}
                aria-label="Allergies and foods to avoid"
              >
                {summary.map((note) => (
                  <p
                    key={note.text}
                    className={note.allergy ? warnings.allergy : undefined}
                  >
                    {note.text}
                  </p>
                ))}
              </section>
            )}
            <EatingPicker
              ask={record ? "How many ate?" : "How many are eating?"}
              picked={eating ?? (skipped ? "skip" : undefined)}
            />
            <h2 className={list.heading}>What you need</h2>
            {rows(false)}
            {extras.size > 0 && (
              <>
                <h2 className={list.heading}>
                  {record
                    ? "Which extras did you have?"
                    : "Which extras this time?"}
                </h2>
                {rows(true)}
                <p>
                  {record
                    ? "Extras you don’t tick aren’t counted."
                    : "Extras you don’t tick stay off the List."}
                </p>
              </>
            )}
          </div>
          <PrimaryButton type="submit">
            {record ? "We made this" : `Plan it for ${nearDay(date, now)}`}
          </PrimaryButton>
        </form>
        <Link href={`/plan/${date}`} className={list.link}>
          {record ? "Back to the night" : "Pick something else"}
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}
