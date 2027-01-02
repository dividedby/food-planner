import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { claudeStatus } from "@/lib/claude";
import { getDb } from "@/lib/db/client";
import { addSimpleMeal } from "../../actions";
import styles from "../../recipes.module.css";
import { SimpleForm } from "../SimpleForm";

export const metadata: Metadata = { title: "Add a simple meal" };

export default async function NewSimpleMeal() {
  await connection();
  const { on, paused, note } = claudeStatus(getDb());

  return (
    <>
      <FarmHeader scene="hills" title="Add a simple meal" animal="hen" />
      <main className={styles.page}>
        <SimpleForm
          save={addSimpleMeal}
          token={randomUUID()}
          claude={{ looks: on && !paused, note }}
        />
        <Link href="/recipes" className={styles.link}>
          Back to Recipes
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
