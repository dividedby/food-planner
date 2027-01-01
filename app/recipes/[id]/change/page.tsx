import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { getDb } from "@/lib/db/client";
import { getOurVersion } from "@/lib/db/recipes";
import {
  categoryLabel,
  CHANGES,
  duration,
  isChangeKind,
  type ChangeKind,
} from "@/lib/recipes/categories";
import { readSize, sizedLine, sizeQuery } from "@/lib/recipes/size";
import { addRecipeChange } from "../../actions";
import styles from "../../recipes.module.css";
import { findRecipe } from "../find";
import { ChangeForm } from "./ChangeForm";

export const metadata: Metadata = { title: "Change it" };

export default async function Change({
  params,
  searchParams,
}: PageProps<"/recipes/[id]/change">) {
  const recipe = await findRecipe(params);
  const { title, body } = getOurVersion(getDb(), recipe.id);
  const query = await searchParams;
  const asked = query.what;
  const what =
    typeof asked === "string" && isChangeKind(asked) ? asked : undefined;

  const href = `/recipes/${recipe.id}`;
  // The size picked on the recipe comes along, to every screen here.
  const size = readSize(query, body);
  const picked = sizeQuery(size);
  const writes = what === "add-ingredient" || what === "replace-ingredient";
  const people = writes && size && "for" in size ? size.for : undefined;
  const amounts =
    writes && size
      ? people
        ? `Amounts are for ${people}.`
        : "Write amounts as the recipe has them."
      : undefined;
  // Ingredients are listed as the recipe page shows them for this many people.
  // Half or double is typed as the recipe has it, so it's listed that way too.
  const lines = what?.endsWith("-step")
    ? body.steps
    : body.ingredients.map((line) => ({
        ...line,
        shown: body.servings ? sizedLine(line, body.servings, size) : undefined,
      }));
  const minutes = (value?: number) => value && duration(value);
  const now: Partial<Record<ChangeKind, string | number>> = {
    title,
    category: categoryLabel(body.category),
    servings: body.servings,
    handsOnMinutes: minutes(body.handsOnMinutes),
    totalMinutes: minutes(body.totalMinutes),
  };
  const offered = (Object.keys(CHANGES) as ChangeKind[]).filter(
    (kind) =>
      !/^(replace|remove)-/.test(kind) ||
      (kind.endsWith("-step") ? body.steps : body.ingredients).length > 0,
  );

  return (
    <>
      <FarmHeader scene="hills" title="Change it" animal="hen" />
      <main className={styles.page}>
        <p>
          <b>{title}</b>. The Original stays as it is.
        </p>
        {what ? (
          <>
            <h2>{CHANGES[what]}</h2>
            {now[what] && <p>Now: {now[what]}</p>}
            <ChangeForm
              key={what}
              save={addRecipeChange.bind(null, recipe.id)}
              made={recipe.createdAt.getTime()}
              token={randomUUID()}
              what={what}
              lines={lines}
              amounts={amounts}
              at={people}
              picked={picked}
            />
            <Link
              href={`${href}/change${picked && `?${picked}`}`}
              className={styles.link}
            >
              Change something else
            </Link>
          </>
        ) : (
          <>
            <h2>What did we do differently?</h2>
            <ul className={styles.choices}>
              {offered.map((kind) => (
                <li key={kind}>
                  <Link
                    href={`${href}/change?what=${kind}${picked && `&${picked}`}`}
                  >
                    {CHANGES[kind]}
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <Link
          href={picked ? `${href}?${picked}` : href}
          className={styles.link}
        >
          Back to the recipe
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
