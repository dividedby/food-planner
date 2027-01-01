import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital, ruleName } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { getAllergies } from "@/lib/db/household";
import { removeRule } from "../actions";
import styles from "../food-rules.module.css";

export const metadata: Metadata = { title: "Remove it?" };

// Only the form's POST removes. Opening this page changes nothing.
export default async function Remove({
  searchParams,
}: PageProps<"/settings/food-rules/remove">) {
  await connection();
  const { key } = await searchParams;
  const allergies = getAllergies(getDb());
  if (typeof key !== "string" || !allergies?.includes(key)) {
    redirect("/settings/food-rules");
  }

  return (
    <>
      <FarmHeader scene="hills" title="Remove it?" animal="cow" />
      <main className={styles.page}>
        <div className={styles.block}>
          <h2>{capital(ruleName(key))}</h2>
          <p>Picnic will stop checking recipes for this allergy.</p>
          {allergies.length === 1 && (
            <p>
              It’s the only one on the list. Without it, allergies are{" "}
              <b>not set</b>, and Picnic won’t check recipes for any.
            </p>
          )}
        </div>
        <form action={removeRule.bind(null, "allergy", key)}>
          <PrimaryButton type="submit">Remove allergy</PrimaryButton>
        </form>
        <Link href="/settings/food-rules" className={styles.link}>
          No, keep it
        </Link>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}
