import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { claudeStatus } from "@/lib/claude";
import { listCategories } from "@/lib/db/categories";
import { getDb } from "@/lib/db/client";
import { listSources } from "@/lib/db/recipes";
import styles from "../recipes.module.css";
import { NewRecipeForm } from "./NewRecipeForm";

export const metadata: Metadata = { title: "Add a recipe" };

export default async function NewRecipe({
  searchParams,
}: PageProps<"/recipes/new">) {
  await connection();
  const sources = listSources(getDb()).map(({ kind, name }) => ({
    kind,
    name,
  }));
  const start = (await searchParams).from === "type" ? "typed" : "start";
  const { on, paused, note } = claudeStatus(getDb());

  return (
    <>
      <FarmHeader scene="hills" title="Add a recipe" animal="hen" />
      <main className={styles.page}>
        <NewRecipeForm
          key={start}
          start={start}
          token={randomUUID()}
          sources={sources}
          categories={listCategories(getDb())}
          claude={{ looks: on && !paused, note }}
        />
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
