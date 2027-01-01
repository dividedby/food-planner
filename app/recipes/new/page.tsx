import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { getDb } from "@/lib/db/client";
import { listSources } from "@/lib/db/recipes";
import styles from "../recipes.module.css";
import { NewRecipeForm } from "./NewRecipeForm";

export const metadata: Metadata = { title: "New recipe" };

export default async function NewRecipe() {
  await connection();
  const sources = listSources(getDb()).map((source) => source.name);

  return (
    <>
      <FarmHeader scene="hills" title="New recipe" animal="hen" />
      <main className={styles.page}>
        <NewRecipeForm token={randomUUID()} sources={[...new Set(sources)]} />
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
