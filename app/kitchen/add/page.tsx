import type { Metadata } from "next";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { isPlace } from "@/lib/kitchen/items";
import { Foods } from "../Foods";
import styles from "../kitchen.module.css";
import { AddForm } from "./AddForm";

export const metadata: Metadata = { title: "Add food" };

export default async function Add({ searchParams }: PageProps<"/kitchen/add">) {
  await connection();
  const { place } = await searchParams;

  return (
    <>
      <FarmHeader scene="hills" title="Add food" />
      <main className={styles.page}>
        <AddForm place={isPlace(place) ? place : ""} />
        <Foods />
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
