import type { Metadata } from "next";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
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
import { WhichOne } from "@/components/WhichOne";
import { checkRecipe, isHeading } from "@/lib/allergy/check";
import { lineNotes, summarise, type Note } from "@/lib/allergy/words";
import { claudeStatus } from "@/lib/claude";
import { mayBeSent } from "@/lib/recipes/look";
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
import { canMakeOriginal } from "@/lib/recipes/make-original";
import { keptNotes, ourSize, wordedBy } from "@/lib/recipes/our-version";
import {
  holdsAmount,
  readSize,
  shownSize,
  sizedLine,
  sizeQuery,
  TIMES,
} from "@/lib/recipes/size";
import { questionFor } from "@/lib/recipes/unclear";
import type { Scaled } from "@/lib/scale/line";
import { today } from "@/lib/today";
import { clarifyIngredient } from "../actions";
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
  if (recipe.kind === "simple") {
    return <SimpleMeal recipe={recipe} query={query} />;
  }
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
  const canMake = !original && canMakeOriginal(recipe, saved);

  const clarify = clarifyIngredient.bind(null, recipe.id);
  // What a line's question sends along with the answer.
  const sent = {
    made: recipe.createdAt.getTime(),
    tab: original ? "original" : "",
    picked,
  };
  // The answer just given, named under its line, if the line still says it.
  const done = body.ingredients.find(
    ({ id, text }) => id === query.line && answered(text, query),
  );
  const refused =
    query.did === "unclarified" &&
    "This line has changed since the page was opened, so nothing was saved.";
  const refusedAt =
    refused && body.ingredients.find((l) => l.id === query.line);
  // Where a mis-tap is put right: wherever the answer was written.
  const inOriginal = recipe.original.ingredients.some(
    ({ id, text }) => id === done?.id && answered(text, query),
  );
  const inOurs =
    ours.body.ingredients.some(
      ({ id, text }) => id === done?.id && answered(text, query),
    ) && wordedBy(getChanges(getDb(), recipe.id), done!.id);
  const fixes = [
    ...(inOriginal
      ? [[`${href}/fix`, inOurs ? "Fix the Original" : "Fix it"]]
      : []),
    ...(inOurs
      ? [
          [
            `${href}/change?what=replace-ingredient${picked && `&${picked}`}`,
            inOriginal ? "Change our version" : "Fix it",
          ],
        ]
      : []),
  ];

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        <Done of={`${query.did} ${query.at}`} className={kitchenStyles.done}>
          {query.did === "old" &&
            "That page was more than a day old, so nothing was saved."}
          {query.did === "gone" &&
            "Someone deleted that recipe, so nothing was saved."}
          {!refusedAt && refused}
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

          <Warnings summary={summary} unset={rules.allergies === null} />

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
                    id={line.id}
                    text={line.text}
                    sized={
                      original
                        ? undefined
                        : sizedLine(line, body.servings, size)
                    }
                    notes={notes.get(line.id)}
                    kitchen={kitchen}
                    amountFor={
                      original && line.at !== body.servings
                        ? line.at
                        : undefined
                    }
                  >
                    <Which line={line} action={clarify} fields={sent} />
                    {line === done && (
                      <Done
                        of={`${query.did} ${query.at}`}
                        className={kitchenStyles.done}
                      >
                        {answered(line.text, query)} Not what you meant?{" "}
                        {fixes.map(([to, words], i) => (
                          <Fragment key={to}>
                            {i > 0 && " "}
                            <Link href={to} className={styles.link}>
                              {words}
                            </Link>
                          </Fragment>
                        ))}
                      </Done>
                    )}
                    {line === refusedAt && (
                      <Done
                        of={`${query.did} ${query.at}`}
                        className={kitchenStyles.done}
                      >
                        {refused}
                      </Done>
                    )}
                  </Ingredient>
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
          {original ? (
            <Link href={`${href}/fix`} className={styles.link}>
              Fix the Original
            </Link>
          ) : (
            <>
              <p>Changes to our version leave the Original alone.</p>
              <ul className={styles.either}>
                <li>
                  <Link href={`${href}/fix`}>
                    <b>Fix the Original</b>
                    <small>The recipe is wrong or unclear.</small>
                  </Link>
                </li>
                <li>
                  <Link href={change}>
                    <b>Change our version</b>
                    <small>We do it differently.</small>
                  </Link>
                </li>
              </ul>
            </>
          )}
        </FolderCard>
        {changes.length > 0 && (
          <OurChanges
            recipeId={recipe.id}
            made={recipe.createdAt.getTime()}
            changes={changes}
          >
            {canMake && (
              <Link href={`${href}/make-original`} className={styles.link}>
                Make this the original
              </Link>
            )}
          </OurChanges>
        )}
        {cookable && (
          <CookedIt recipe={recipe} now={now} was={was} picked={picked} />
        )}
        {recorded && (
          <Tonight recipeId={recipe.id} now={now} recorded={recorded} />
        )}
        <Wording recipe={recipe} />
        <div className={styles.quiet}>
          <Link href={`${href}/edit`} className={styles.link}>
            Edit source and sticker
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

/** "Cooked it", which records tonight as the page showed it. */
function CookedIt({
  recipe,
  now,
  was,
  picked,
}: {
  recipe: Awaited<ReturnType<typeof findRecipe>>;
  now: string;
  was: string;
  /** The size picked, as it goes in an address */
  picked: string;
}) {
  return (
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
  );
}

/** What "Cooked it" gives way to once tonight is recorded. */
function Tonight({
  recipeId,
  now,
  recorded,
}: {
  recipeId: number;
  now: string;
  recorded: NonNullable<ReturnType<typeof getNight>>;
}) {
  return (
    <div className={styles.block}>
      <p>
        {recorded.actualRecipeId === recipeId
          ? "You cooked this tonight."
          : `Tonight is already recorded as ${recordedMeal(recorded)!.name}.`}
      </p>
      <Link href={`/plan/${now}`} className={styles.link}>
        See the night
      </Link>
    </div>
  );
}

/**
 * A simple meal's page. It has one version, its amounts are for one person, and
 * every food is warned about, extras included. "Cooked it" records tonight's own
 * picks when it's planned, and otherwise asks for them first.
 */
function SimpleMeal({
  recipe,
  query,
}: {
  recipe: Awaited<ReturnType<typeof findRecipe>>;
  query: Record<string, string | string[] | undefined>;
}) {
  const { title, original: body } = recipe;
  const href = `/recipes/${recipe.id}`;
  const db = getDb();
  const rules = {
    allergies: getAllergies(db),
    avoid: getFoodsToAvoid(db),
  };
  const result = checkRecipe({ title, body }, rules);
  const notes = lineNotes(result, rules, body);
  const kitchen = getKitchen(db);
  const now = today();
  const night = getNight(db, now);
  const planned = night?.plannedRecipeId === recipe.id;
  const clarify = clarifyIngredient.bind(null, recipe.id);
  const sent = { made: recipe.createdAt.getTime(), tab: "", picked: "" };
  const done = body.ingredients.find(
    ({ id, text }) => id === query.line && answered(text, query),
  );
  const refused =
    query.did === "unclarified" &&
    "This line has changed since the page was opened, so nothing was saved.";
  const refusedAt =
    refused && body.ingredients.find((l) => l.id === query.line);
  const extras = new Set(recipe.extraLines);
  const said = (words: ReactNode) => (
    <Done of={`${query.did} ${query.at}`} className={kitchenStyles.done}>
      {words}
    </Done>
  );
  const list = (extra: boolean) => {
    const lines = body.ingredients.filter(({ id }) => extras.has(id) === extra);
    return (
      lines.length > 0 && (
        <>
          <h2 className={styles.heading}>
            {extra ? "Extras, if you want them" : "What you need"}
          </h2>
          <ul className={styles.lines}>
            {lines.map((line) => (
              <Ingredient
                key={line.id}
                id={line.id}
                text={line.text}
                notes={notes.get(line.id)}
                kitchen={kitchen}
              >
                <Which line={line} action={clarify} fields={sent} />
                {line === done &&
                  said(
                    <>
                      {answered(line.text, query)} Not what you meant?{" "}
                      <Link href={`${href}/edit-meal`} className={styles.link}>
                        Fix it
                      </Link>
                    </>,
                  )}
                {line === refusedAt && said(refused)}
              </Ingredient>
            ))}
          </ul>
        </>
      )
    );
  };

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        {said(
          <>
            {query.did === "old" &&
              "That page was more than a day old, so nothing was saved."}
            {query.did === "gone" &&
              "Someone deleted that recipe, so nothing was saved."}
            {!refusedAt && refused}
          </>,
        )}
        <div className={styles.block}>
          <div className={styles.title}>
            <MealSticker id={recipe.sticker ?? "something-else"} size="large" />
            <div>
              <h1>{title}</h1>
              <small>Simple meal. Amounts are for one person.</small>
            </div>
          </div>
          <Warnings
            summary={summarise(result, rules, body)}
            unset={rules.allergies === null}
          />
          {list(false)}
          {list(true)}
          <ul className={styles.either}>
            <li>
              <Link href={`${href}/edit-meal`}>
                <b>Edit this meal</b>
                <small>Its name, foods or sticker.</small>
              </Link>
            </li>
            <li>
              <Link href={`${href}/steps`}>
                <b>Add steps</b>
                <small>Turn it into a recipe.</small>
              </Link>
            </li>
          </ul>
        </div>
        {night?.actualKind ? (
          <Tonight recipeId={recipe.id} now={now} recorded={night} />
        ) : planned ? (
          <CookedIt
            recipe={recipe}
            now={now}
            was={planWas(db, now)}
            picked=""
          />
        ) : (
          <PrimaryButton href={`/plan/${now}/simple/${recipe.id}?made=1`}>
            Cooked it
          </PrimaryButton>
        )}
        <Wording recipe={recipe} />
        <div className={styles.quiet}>
          <Link href={`${href}/delete`} className={styles.link}>
            Delete meal
          </Link>
        </div>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}

/** What the allergy check found, above the ingredients. */
function Warnings({ summary, unset }: { summary: Note[]; unset: boolean }) {
  return (
    <>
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
      {unset && (
        <Link href="/settings/food-rules" className={warnings.link}>
          Tell Picnic about allergies
        </Link>
      )}
    </>
  );
}

/** "Have Claude check the wording", when it may and Claude is set up. */
function Wording({
  recipe,
}: {
  recipe: Awaited<ReturnType<typeof findRecipe>>;
}) {
  const claude = claudeStatus(getDb());
  const checkable =
    claude.on &&
    mayBeSent(recipe) &&
    recipe.original.ingredients.some(({ text }) => !isHeading(text));
  if (!checkable) return null;
  if (claude.paused) return <p>{claude.note}</p>;
  return (
    <div>
      {!recipe.lookedAt && <p>Claude hasn’t checked this one yet.</p>}
      <Link href={`/recipes/${recipe.id}/check`} className={styles.link}>
        {recipe.lookedAt
          ? "Check the wording again"
          : "Have Claude check the wording"}
      </Link>
      {claude.note && <p>{claude.note}</p>}
    </div>
  );
}

/** "“pepper” is now …", when the address says so and the line bears it out. */
function answered(text: string, query: Record<string, unknown>) {
  const { did, word, choice } = query;
  if (did !== "clarified" || typeof word !== "string") return;
  const question = questionFor(word);
  // The address can hold anything, and only our own words are said.
  if (question?.word !== word) return;
  const picked = question.choices.find(({ id }) => id === choice);
  if (!picked || !text.toLowerCase().includes(picked.words)) return;
  return `“${word.toLowerCase()}” is now “${picked.words}” in the recipe.`;
}

/** The question about a line that uses a word for more than one food. */
function Which({
  line,
  action,
  fields,
}: {
  line: { id: string; text: string };
  action: (data: FormData) => Promise<void>;
  fields: Record<string, string | number>;
}) {
  const question = questionFor(line.text);
  return (
    question && (
      <WhichOne
        ask={question.ask}
        choices={question.choices}
        action={action}
        fields={{ ...fields, line: line.id, was: line.text }}
      />
    )
  );
}

/**
 * The line, with the sticker of the first food Picnic knows. `text` is as typed,
 * and what the sticker and the notes go by. `sized` is what's shown, and what's
 * looked for in the `kitchen`, since amounts matter in the freezer.
 */
function Ingredient({
  id,
  text,
  sized,
  notes = [],
  kitchen,
  amountFor,
  children,
}: {
  id: string;
  text: string;
  sized?: Scaled;
  notes?: Note[];
  kitchen?: Kitchen;
  /** The size the amount is written for, when the recipe serves another */
  amountFor?: number;
  /** Goes under the line and its notes */
  children?: ReactNode;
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
    amountFor && (
      <small key="amount-for" className={warnings.note}>
        This amount is for {amountFor}.
      </small>
    ),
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
        <div id={`line-${id}`}>
          <b>{shown}</b>
          {said}
          {children}
        </div>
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
      <div id={`line-${id}`}>
        {stock ? (
          <span className={styles.said}>
            <span>{shown}</span>
            <StateChip state={stock.state} />
          </span>
        ) : (
          shown
        )}
        {said}
        {children}
      </div>
    </li>
  );
}
