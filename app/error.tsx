"use client";

import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import styles from "./recipes/recipes.module.css";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <>
      <FarmHeader scene="hills" title="That didn’t work" animal="cow" />
      <main className={styles.page}>
        <p role="alert" className={styles.block}>
          Something went wrong on our end. Try again, or pick another page
          below.
        </p>
        <PrimaryButton onClick={retry}>Try again</PrimaryButton>
      </main>
      <BottomNav />
    </>
  );
}
