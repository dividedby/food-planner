import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { addSimpleMeal } from "@/app/recipes/actions";
import list from "@/app/recipes/recipes.module.css";
import { SimpleForm } from "@/app/recipes/simple/SimpleForm";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { claudeStatus } from "@/lib/claude";
import { getDb } from "@/lib/db/client";
import { getNight } from "@/lib/db/nights";
import { today } from "@/lib/today";
import { canChange, isPlanDay, longDay, weekdayName } from "@/lib/week";
import styles from "../../plan.module.css";

export const metadata: Metadata = { title: "Something simple" };

/** Making a simple meal from a night, which it's then planned for. */
export default async function SomethingSimple({
  params,
}: PageProps<"/plan/[date]/simple">) {
  await connection();
  const { date } = await params;
  if (!isPlanDay(date)) notFound();
  const now = today();
  const db = getDb();
  if (!canChange(date, getNight(db, date), now)) redirect(`/plan/${date}`);
  const { on, paused, note } = claudeStatus(db);

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={list.page}>
        <h1 className={styles.title}>{longDay(date, now)}</h1>
        <SimpleForm
          save={addSimpleMeal}
          token={randomUUID()}
          night={date}
          claude={{ looks: on && !paused, note }}
        />
        <Link href={`/plan/${date}`} className={list.link}>
          Back to {weekdayName(date)}
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}
