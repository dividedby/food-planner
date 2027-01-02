import type { Metadata } from "next";
import Link from "next/link";
import kitchenStyles from "@/app/kitchen/kitchen.module.css";
import { cookTonight } from "@/app/plan/actions";
import { recordedMeal } from "@/app/plan/said";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { FolderCard } from "@/components/FolderCard";
import { MealSticker } from "@/components/MealSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { StateChip } from "@/components/StateChip";
import { checkRecipe, isHeading } from "@/lib/allergy/check";
import { lineNotes, summarise, type Note } from "@/lib/allergy/words";
import { listCategories } from "@/lib/db/categories";
import { getDb } from "@/lib/db/client";
import { getAllergies, getFoodsToAvoid } from "@/lib/db/household";
import { getKitchen } from "@/lib/db/kitchen";
import { getNight, planWas } from "@/lib/db/nights";
import { getChanges, getOurVersion } from "@/lib/db/recipes";
import { getFood, parseIngredient } from "@/lib/ingredients";
import { lineStock, stockNotes, type Kitchen } from "@/lib/kitchen/stock";
import {
  categoryIds,
  categoryNames,
  duration,
  NOT_CHANGED,
} from "@/lib/recipes/categories";
import { describeChanges } from "@/lib/recipes/changes";
import { keptNotes, ourSize } from "@/lib/recipes/our-version";
import {
  holdsAmount,
  readSize,
  shownSize,
  sizedLine,
  sizeQuery,
  TIMES,
} from "@/lib/recipes/size";
import type { Scaled } from "@/lib/scale/line";
import { today } from "@/lib/today";
import styles from "../recipes.module.css";
import warnings from "../warnings.module.css";
import { findRecipe } from "./find";
import { OurChanges } from "./OurChanges";
import { ServingsPicker } from "./ServingsPicker";

const FROM = {
  website: "From a website",
  book: "From a book",
  person: "From",
  other: "From another site",
};

export async function generateMetadata({
  params,
}: PageProps<"/recipes/[id]">): Promise<Metadata> {
  const recipe = await findRecipe(params);
  return { title: getOurVersion(getDb(), recipe.id).title };
}

export default async function RecipePage({
  params,
  searchParams,
}: PageProps<"/recipes/[id]">) {
  const recipe = await findRecipe(params);
  const query = await searchParams;
  const original = query.tab === "original";
  const ours = getOurVersion(getDb(), recipe.id);
  const { title, body } = original
    ? { title: recipe.title, body: recipe.original }
    : ours;
  // The pick in the address stays on both tabs, though only our version's
  // amounts change with it.
  const asked = readSize(query, ours.body);
  const picked = sizeQuery(asked);
  const saved = original ? [] : getChanges(getDb(), recipe.id);
  const kept = ourSize(saved)?.servings;
  const size = original ? undefined : shownSize(asked, kept, ours.body);
  const shownFor =
    size && "for" in size && size.for !== body.servings ? size.for : undefined;
  const times = size && "x" in size ? TIMES[size.x] : undefined;
  const resized = Boolean(shownFor || times);

  const href = `/recipes/${recipe.id}`;
  const tabs = [
    { label: "Our version", href: picked ? `${href}?${picked}` : href },
    {
      label: "Original",
      href: `${href}?tab=original${picked && `&${picked}`}`,
    },
  ];
  const categories = listCategories(getDb());
  const facts = [
    categoryNames(categoryIds(body), categories),
    body.handsOnMinutes && `${duration(body.handsOnMinutes)} hands-on`,
    body.totalMinutes && `${duration(body.totalMinutes)} total`,
    body.servings &&
      (shownFor
        ? `makes ${body.servings}, shown for ${shownFor}`
        : `serves ${body.servings}`),
    times?.said,
  ]
    .filter(Boolean)
    .join(", ");
  const { source, sourceDetail, url } = recipe;
  const changes = describeChanges(
    { title: recipe.title, body: recipe.original },
    saved,
    categories,
  );
  // The tab being shown is what's checked. The Original has no notes of ours.
  const rules = {
    allergies: getAllergies(getDb()),
    avoid: getFoodsToAvoid(getDb()),
  };
  const result = checkRecipe({ title, body, notes: keptNotes(saved) }, rules);
  const summary = summarise(result, rules, body);
  const notes = lineNotes(result, rules, body);
  // The Original is the source's recipe, with nothing of ours on it.
  const kitchen = original ? undefined : getKitchen(getDb());
  // Tonight is cooked from our version, until it's recorded.
  const now = today();
  const night = original ? undefined : getNight(getDb(), now);
  const recorded = night?.actualKind ? night : undefined;
  const cookable = !original && !recorded;
  // Tonight's plan, which Cooked it sends as it's shown.
  const was = cookable ? planWas(getDb(), now) : "";
  const change = `${href}/change${picked && `?${picked}`}`;

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        <Done of={`${query.did} ${query.at}`} className={kitchenStyles.done}>
          {query.did === "old" &&
            "That page was more than a day old, so nothing was saved."}
        </Done>
        <FolderCard
          tabs={tabs}
          current={tabs[original ? 1 : 0].href}
          label="Recipe versions"
        >
          <div className={styles.title}>
            <MealSticker id={recipe.sticker ?? "something-else"} size="large" />
            <div>
              <h1>{title}</h1>
              {/* Reads out the new size when it's picked. It's there even
                  when empty, or a screen reader would miss what comes. */}
              <small role="status">{facts}</small>
            </div>
          </div>
          {!original && body.ingredients.length > 0 && (
            <ServingsPicker
              href={href}
              servings={body.servings}
              size={size}
              ours={kept}
            />
          )}
          {source ? (
            <p>
              {FROM[source.kind]}: <b>{source.name}</b>
              {sourceDetail && `, ${sourceDetail}`}
            </p>
          ) : (
            sourceDetail && <p>{sourceDetail}</p>
          )}
          {url && /^https?:/.test(url) && (
            <a href={url} className={styles.link} rel="noreferrer">
              See it on {new URL(url).hostname.replace(/^www\./, "")}
            </a>
          )}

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
          {rules.allergies === null && (
            <Link href="/settings/food-rules" className={warnings.link}>
              Tell Picnic about allergies
            </Link>
          )}

          {body.ingredients.length > 0 && (
            <>
              {resized && (
                <p className={styles.heading}>
                  Only the ingredient list is changed. Steps, pan size, times
                  and temperatures are as written.
                </p>
              )}
              <h2 className={styles.heading}>Ingredients</h2>
              <ul className={styles.lines}>
                {body.ingredients.map((line) => (
                  <Ingredient
                    key={line.id}
                    text={line.text}
                    sized={
                      original
                        ? undefined
                        : sizedLine(line, body.servings, size)
                    }
                    notes={notes.get(line.id)}
                    kitchen={kitchen}
                  />
                ))}
              </ul>
            </>
          )}
          {body.steps.length > 0 && (
            <>
              <h2 className={styles.heading}>Steps</h2>
              <ol className={styles.steps}>
                {body.steps.map((step) => (
                  <li key={step.id}>
                    {step.text}
                    {resized && holdsAmount(step.text) && (
                      <small className={warnings.note}>Amount as written</small>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
          {original && (
            <Link href={`${href}/fix`} className={styles.link}>
              Fix a mistake
            </Link>
          )}
        </FolderCard>
        {changes.length > 0 && (
          <OurChanges
            recipeId={recipe.id}
            made={recipe.createdAt.getTime()}
            changes={changes}
          />
        )}
        {cookable && (
          <form key={`${now} ${was}`} action={cookTonight} autoComplete="off">
            <input
              type="hidden"
              name="recipe"
              value={`${recipe.id} ${recipe.createdAt.getTime()}`}
            />
            <input type="hidden" name="was" value={was} />
            <input type="hidden" name="date" value={now} />
            <input type="hidden" name="picked" value={picked} />
            <PrimaryButton type="submit">Cooked it</PrimaryButton>
          </form>
        )}
        {recorded && (
          <>
            <div className={styles.block}>
              <p>
                {recorded.actualRecipeId === recipe.id
                  ? "You cooked this tonight."
                  : `Tonight is already recorded as ${recordedMeal(recorded)!.name}.`}
              </p>
              <Link href={`/plan/${now}`} className={styles.link}>
                See the night
              </Link>
            </div>
            <PrimaryButton href={change}>Change it</PrimaryButton>
          </>
        )}
        <div className={styles.quiet}>
          {cookable && (
            <Link href={change} className={styles.link}>
              Change it
            </Link>
          )}
          <Link href={`${href}/edit`} className={styles.link}>
            Edit details
          </Link>
          <Link href={`${href}/delete`} className={styles.link}>
            Delete recipe
          </Link>
        </div>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}

/**
 * The line, with the sticker of the first food Picnic knows. `text` is as typed,
 * and what the sticker and the notes go by. `sized` is what's shown, and what's
 * looked for in the `kitchen`, since amounts matter in the freezer.
 */
function Ingredient({
  text,
  sized,
  notes = [],
  kitchen,
}: {
  text: string;
  sized?: Scaled;
  notes?: Note[];
  kitchen?: Kitchen;
}) {
  const shown = sized?.text ?? text;
  const line = kitchen && lineStock(kitchen, shown);
  // A line Picnic can't read gets no mark: the notes already say so.
  const stock = line && line.state !== "check" ? line : undefined;
  const said = [
    ...notes.map((note) => (
      <small
        key={note.text}
        className={`${warnings.note} ${note.allergy ? warnings.allergy : ""}`}
      >
        {note.text}
      </small>
    )),
    sized?.status === "not-changed" && (
      <small key="not-changed" className={warnings.note}>
        {NOT_CHANGED}
      </small>
    ),
    sized?.halfEgg && (
      <small key="half-egg" className={warnings.note}>
        Beat an egg and use half.
      </small>
    ),
    ...(stock ? stockNotes(stock) : []).map((note) => (
      <small key={note} className={styles.stock}>
        {note}
      </small>
    )),
  ];
  // "For the sauce:"
  if (isHeading(text)) {
    return (
      <li className={styles.line}>
        <span>
          <b>{shown}</b>
          {said}
        </span>
      </li>
    );
  }
  const food = parseIngredient(text).foods.flatMap(
    ({ foodId }) => (foodId && getFood(foodId)) || [],
  )[0];
  return (
    <li className={styles.line}>
      {food ? (
        <MealSticker id={food.sticker} size="small" />
      ) : (
        <span className={styles.noSticker} />
      )}
      <span>
        {stock ? (
          <span className={styles.said}>
            <span>{shown}</span>
            <StateChip state={stock.state} />
          </span>
        ) : (
          shown
        )}
        {said}
      </span>
    </li>
  );
}
