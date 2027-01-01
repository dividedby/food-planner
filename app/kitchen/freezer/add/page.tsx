import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { UNITS } from "@/lib/kitchen/freezer";
import { today } from "@/lib/today";
import { freezeSomething } from "../../actions";
import { Foods } from "../../Foods";
import styles from "../../kitchen.module.css";
import { FreezerForm } from "../FreezerForm";

export const metadata: Metadata = { title: "Freeze something" };

export default async function Add() {
  await connection();

  return (
    <>
      <FarmHeader scene="hills" title="Freeze something" />
      <main className={styles.page}>
        <FreezerForm
          save={freezeSomething}
          permalink="/kitchen/freezer/add"
          token={randomUUID()}
          units={UNITS}
          initial={{ day: today() }}
          food
          button="Freeze it"
        />
        <Link href="/kitchen/freezer" className={styles.link}>
          Done
        </Link>
        <Foods />
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
