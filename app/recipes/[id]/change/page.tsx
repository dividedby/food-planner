import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { listCategories } from "@/lib/db/categories";
import { getDb } from "@/lib/db/client";
import { cookedOn } from "@/lib/db/nights";
import { getChanges, getOurVersion } from "@/lib/db/recipes";
import {
  categoryIds,
  categoryNames,
  CHANGES,
  duration,
  isChangeKind,
  isNightChange,
  pickerValues,
  type ChangeKind,
} from "@/lib/recipes/categories";
import { ourSize } from "@/lib/recipes/our-version";
import { readSize, shownSize, sizedLine, sizeQuery } from "@/lib/recipes/size";
import { today } from "@/lib/today";
import { isPlanDay, longDay } from "@/lib/week";
import { addRecipeChange } from "../../actions";
import styles from "../../recipes.module.css";
import { findVersioned } from "../find";
import { ChangeForm } from "./ChangeForm";

export const metadata: Metadata = { title: "Change our version" };

export default async function Change({
  params,
  searchParams,
}: PageProps<"/recipes/[id]/change">) {
  const recipe = await findVersioned(params);
  const query = await searchParams;
  const href = `/recipes/${recipe.id}`;
  // A change for one night is made to that night's own meal.
  const night = query.night;
  const cooked =
    night === undefined ? undefined : cookedOn(getDb(), night, recipe.id);
  if (night !== undefined && !cooked) {
    const to = typeof night === "string" && isPlanDay(night) ? night : "";
    return (
      <>
        <FarmHeader scene="hills" title="Change our version" animal="hen" />
        <main className={styles.page}>
          <p className={styles.block}>
            That night isn’t recorded with this recipe any more, so nothing can
            be added to it.
          </p>
          <Link href={to ? `/plan/${to}` : href} className={styles.link}>
            {to ? "Back to the night" : "Back to the recipe"}
          </Link>
        </main>
        <BottomNav current="plan" />
      </>
    );
  }
  const { title, body } = cooked ?? getOurVersion(getDb(), recipe.id);
  const what =
    typeof query.what === "string" &&
    isChangeKind(query.what) &&
    (!cooked || isNightChange(query.what))
      ? query.what
      : undefined;

  // The size picked on the recipe comes along, to every screen here.
  const asked = readSize(query, body);
  const picked = sizeQuery(asked);
  const kept = ourSize(getChanges(getDb(), recipe.id))?.servings;
  // Amounts typed here are for the size the recipe showed.
  const size = shownSize(asked, kept, body);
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
  const categories = listCategories(getDb());
  const ids = categoryIds(body);
  const now: Partial<Record<ChangeKind, string | number>> = {
    title,
    category: categoryNames(ids, categories),
    servings: body.servings,
    scale: body.servings && (kept ?? body.servings),
    handsOnMinutes: minutes(body.handsOnMinutes),
    totalMinutes: minutes(body.totalMinutes),
  };
  // Where this page is, for one kind of change or for the list of them.
  const here = (kind?: ChangeKind) => {
    const asks = [
      kind && `what=${kind}`,
      cooked && `night=${cooked.date}`,
      picked,
    ]
      .filter(Boolean)
      .join("&");
    return `${href}/change${asks && `?${asks}`}`;
  };
  const offered = (Object.keys(CHANGES) as ChangeKind[]).filter((kind) => {
    if (cooked && !isNightChange(kind)) return false;
    // A size is worked out from how many the recipe makes.
    if (kind === "scale") return Boolean(body.servings);
    return (
      !/^(replace|remove)-/.test(kind) ||
      (kind.endsWith("-step") ? body.steps : body.ingredients).length > 0
    );
  });

  return (
    <>
      <FarmHeader scene="hills" title="Change our version" animal="hen" />
      <main className={styles.page}>
        <p>
          <b>{title}</b>
          {cooked && `, ${longDay(cooked.date, today())}`}. The Original stays
          as it is.
        </p>
        <Link href={`${href}/fix`} className={styles.link}>
          Recipe wrong or unclear? Fix the Original
        </Link>
        {what ? (
          <>
            <h2>{CHANGES[what]}</h2>
            {now[what] && <p>Now: {now[what]}</p>}
            <ChangeForm
              key={what}
              save={addRecipeChange.bind(null, recipe.id)}
              made={recipe.createdAt.getTime()}
              night={cooked?.date}
              token={randomUUID()}
              what={what}
              lines={lines}
              amounts={amounts}
              at={people}
              // A new size of ours should be what shows on the way back.
              picked={what === "scale" ? "" : picked}
              categories={categories}
              {...(what === "category" && {
                saved: pickerValues("value", ids, categories),
                wasCategories: ids.join(","),
              })}
            />
            <Link href={here()} className={styles.link}>
              Change something else
            </Link>
          </>
        ) : (
          <>
            <h2>What did we do differently?</h2>
            <ul className={styles.choices}>
              {offered.map((kind) => (
                <li key={kind}>
                  <Link href={here(kind)}>{CHANGES[kind]}</Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {cooked ? (
          <Link href={`/plan/${cooked.date}`} className={styles.link}>
            Back to the night
          </Link>
        ) : (
          <Link
            href={picked ? `${href}?${picked}` : href}
            className={styles.link}
          >
            Back to the recipe
          </Link>
        )}
      </main>
      <BottomNav current={cooked ? "plan" : "recipes"} />
    </>
  );
}
