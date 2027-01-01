import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { FolderCard } from "@/components/FolderCard";
import { MealSticker } from "@/components/MealSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getDb } from "@/lib/db/client";
import { getChanges, getOurVersion } from "@/lib/db/recipes";
import { getFood, parseIngredient } from "@/lib/ingredients";
import { categoryLabel, duration } from "@/lib/recipes/categories";
import { describeChanges } from "@/lib/recipes/changes";
import styles from "../recipes.module.css";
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
  const changes = original
    ? []
    : describeChanges(
        { title: recipe.title, body: recipe.original },
        getChanges(getDb(), recipe.id),
      );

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

          {body.ingredients.length > 0 && (
            <>
              <h2 className={styles.heading}>Ingredients</h2>
              <ul className={styles.lines}>
                {body.ingredients.map((line) => (
                  <Ingredient key={line.id} text={line.text} />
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
function Ingredient({ text }: { text: string }) {
  // "For the sauce:"
  if (text.trimEnd().endsWith(":")) {
    return (
      <li className={styles.line}>
        <b>{text}</b>
      </li>
    );
  }
  const { foods, recognised } = parseIngredient(text);
  const food = foods.flatMap(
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
        {!recognised && <small>Picnic doesn’t know this one yet</small>}
      </span>
    </li>
  );
}
