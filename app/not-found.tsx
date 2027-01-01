import type { Metadata } from "next";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import styles from "./recipes/recipes.module.css";

export const metadata: Metadata = { title: "Nothing here" };

// Plan, Kitchen and List land here until they're built.
export default function NotFound() {
  return (
    <>
      <FarmHeader scene="hills" title="Nothing here" animal="cow" />
      <main className={styles.page}>
        <p className={styles.block}>
          This page isn’t built yet, or it’s gone. Your recipes are safe.
        </p>
        <PrimaryButton href="/recipes">See recipes</PrimaryButton>
      </main>
      <BottomNav />
    </>
  );
}
