import type { Metadata } from "next";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import styles from "./page.module.css";

export const metadata: Metadata = { title: "Stats" };

export default function Stats() {
  return (
    <>
      <FarmHeader scene="hills" title="Stats" animal="hen" />
      <main className={styles.block}>
        <h2>Once there’s some history</h2>
        <p>
          This page will show what you make most, meals you loved but haven’t
          had in a while, recipes that were harder than they looked, and what
          the app has learned.
        </p>
      </main>
      <BottomNav current="stats" />
    </>
  );
}
