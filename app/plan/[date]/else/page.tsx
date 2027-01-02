import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import list from "@/app/recipes/recipes.module.css";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getDb } from "@/lib/db/client";
import { getGear } from "@/lib/db/household";
import { getKitchen } from "@/lib/db/kitchen";
import { getNight, planWas } from "@/lib/db/nights";
import { listRecipes } from "@/lib/db/recipes";
import { readFilters } from "@/lib/recipes/browse";
import { MAX } from "@/lib/recipes/categories";
import { today } from "@/lib/today";
import { isPlanDay, longDay } from "@/lib/week";
import { recordMeal } from "../../actions";
import styles from "../../plan.module.css";
import { Picker, Unchecked } from "../Picker";

export const metadata: Metadata = { title: "Made something else" };

export default async function SomethingElse({
  params,
  searchParams,
}: PageProps<"/plan/[date]/else">) {
  await connection();
  const { date } = await params;
  if (!isPlanDay(date)) notFound();
  const query = await searchParams;
  const now = today();
  const db = getDb();
  const night = getNight(db, date);
  if (date > now || night?.actualKind) redirect(`/plan/${date}`);

  const kitchen = getKitchen(db);
  const was = planWas(db, date);
  const action = recordMeal.bind(null, date);
  const { q } = readFilters(query, []);

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={list.page}>
        <h1 className={styles.title}>What did you make?</h1>
        <p>{longDay(date, now)}</p>
        <Unchecked db={db} />
        <section className={list.block} aria-labelledby="saved">
          <h2 id="saved">One of our recipes</h2>
          <Picker
            page={`/plan/${date}/else`}
            q={q}
            all={listRecipes(db, kitchen)}
            grouped={Boolean(kitchen)}
            gear={getGear(db)}
            plannedId={night?.plannedRecipeId}
            action={action}
            was={was}
            simple={(id) => `/plan/${date}/simple/${id}?made=1`}
          />
        </section>
        <form
          key={was}
          action={action}
          autoComplete="off"
          className={list.form}
        >
          <input type="hidden" name="was" value={was} />
          <input type="hidden" name="kind" value="something-else" />
          <label className={list.field}>
            Something not saved here
            <input
              type="text"
              name="title"
              maxLength={MAX.title}
              className={list.input}
            />
          </label>
          <PrimaryButton type="submit">Save</PrimaryButton>
        </form>
        <Link href={`/plan/${date}`} className={list.link}>
          Back to the night
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}
