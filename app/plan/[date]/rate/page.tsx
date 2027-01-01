import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import list from "@/app/recipes/recipes.module.css";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { MealSticker } from "@/components/MealSticker";
import { TapeLabel } from "@/components/TapeLabel";
import { getDb } from "@/lib/db/client";
import { getNight, recordedWas } from "@/lib/db/nights";
import { duration } from "@/lib/recipes/categories";
import { today } from "@/lib/today";
import { isPlanDay, tapeDay } from "@/lib/week";
import { saveRating } from "../../actions";
import styles from "../../plan.module.css";
import { asks, recordedMeal } from "../../said";
import { RateForm } from "./RateForm";

export const metadata: Metadata = { title: "Rate a meal" };

export default async function Rate({ params }: PageProps<"/plan/[date]/rate">) {
  await connection();
  const { date } = await params;
  if (!isPlanDay(date)) notFound();
  const night = getNight(getDb(), date);
  const meal = recordedMeal(night);
  if (!night || !meal) redirect(`/plan/${date}`);

  // The night's own copy: what the recipe said when we cooked it.
  const total = night.actualMeal?.totalMinutes;
  const shown = {
    rating: night.rating ?? "",
    ease: night.ease ?? "",
    tookMinutes: String(night.tookMinutes ?? ""),
    notes: night.notes ?? "",
  };
  const record = recordedWas(night);

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={list.page}>
        <div className={styles.rateTop}>
          <MealSticker id={meal.stickerId} size={96} />
          <TapeLabel tone="pink">{tapeDay(date, today())}</TapeLabel>
          <h1 className={styles.title}>{meal.name}</h1>
        </div>
        <RateForm
          // Not the answers too: without JavaScript a refused save keeps its
          // error and typed values only while the key stays the same.
          key={record}
          save={saveRating.bind(null, date)}
          record={record}
          shown={shown}
          asks={asks(night)}
          said={total ? `The recipe says ${duration(total)}.` : undefined}
        />
        <Link href={`/plan/${date}`} className={`${list.link} ${styles.skip}`}>
          Skip for now
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}
