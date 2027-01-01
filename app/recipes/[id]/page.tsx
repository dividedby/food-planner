import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { FolderCard } from "@/components/FolderCard";
import { MealSticker } from "@/components/MealSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { checkRecipe, isHeading } from "@/lib/allergy/check";
import { lineNotes, summarise, type Note } from "@/lib/allergy/words";
import { getDb } from "@/lib/db/client";
import { getAllergies, getFoodsToAvoid } from "@/lib/db/household";
import { getChanges, getOurVersion } from "@/lib/db/recipes";
import { getFood, parseIngredient } from "@/lib/ingredients";
import { categoryLabel, duration } from "@/lib/recipes/categories";
import { describeChanges } from "@/lib/recipes/changes";
import { keptNotes } from "@/lib/recipes/our-version";
import styles from "../recipes.module.css";
import warnings from "../warnings.module.css";
import { findRecipe } from "./find";
import { OurChanges } from "./OurChanges";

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
  const original = (await searchParams).tab === "original";
  const { title, body } = original
    ? { title: recipe.title, body: recipe.original }
    : getOurVersion(getDb(), recipe.id);

  const href = `/recipes/${recipe.id}`;
  const tabs = [
    { label: "Our version", href },
    { label: "Original", href: `${href}?tab=original` },
  ];
  const facts = [
    categoryLabel(body.category),
    body.handsOnMinutes && `${duration(body.handsOnMinutes)} hands-on`,
    body.totalMinutes && `${duration(body.totalMinutes)} total`,
    body.servings && `serves ${body.servings}`,
  ]
    .filter(Boolean)
    .join(", ");
  const { source, sourceDetail, url } = recipe;
  const saved = original ? [] : getChanges(getDb(), recipe.id);
  const changes = describeChanges(
    { title: recipe.title, body: recipe.original },
    saved,
  );
  // The tab being shown is what's checked. The Original has no notes of ours.
  const rules = {
    allergies: getAllergies(getDb()),
    avoid: getFoodsToAvoid(getDb()),
  };
  const result = checkRecipe({ title, body, notes: keptNotes(saved) }, rules);
  const summary = summarise(result, rules, body);
  const notes = lineNotes(result, rules, body);

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        <FolderCard
          tabs={tabs}
          current={tabs[original ? 1 : 0].href}
          label="Recipe versions"
        >
          <div className={styles.title}>
            <MealSticker id={recipe.sticker ?? "something-else"} size="large" />
            <div>
              <h1>{title}</h1>
              {facts && <small>{facts}</small>}
            </div>
          </div>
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
              <h2 className={styles.heading}>Ingredients</h2>
              <ul className={styles.lines}>
                {body.ingredients.map((line) => (
                  <Ingredient
                    key={line.id}
                    text={line.text}
                    notes={notes.get(line.id)}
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
                  <li key={step.id}>{step.text}</li>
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
        <PrimaryButton href={`${href}/change`}>Change it</PrimaryButton>
        <div className={styles.quiet}>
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

/** The line as typed, with the sticker of the first food Picnic knows. */
function Ingredient({ text, notes = [] }: { text: string; notes?: Note[] }) {
  const said = notes.map((note) => (
    <small
      key={note.text}
      className={`${warnings.note} ${note.allergy ? warnings.allergy : ""}`}
    >
      {note.text}
    </small>
  ));
  // "For the sauce:"
  if (isHeading(text)) {
    return (
      <li className={styles.line}>
        <span>
          <b>{text}</b>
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
        {text}
        {said}
      </span>
    </li>
  );
}
