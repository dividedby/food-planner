import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { Foods } from "@/app/kitchen/Foods";
import kitchen from "@/app/kitchen/kitchen.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { MealSticker } from "@/components/MealSticker";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { listExtras } from "@/lib/db/list";
import { removeFromExtras } from "../actions";
import styles from "../list.module.css";
import { extraSticker } from "../said";
import { AddForm } from "./AddForm";

export const metadata: Metadata = { title: "Add something" };

export default async function Add({ searchParams }: PageProps<"/list/add">) {
  await connection();
  const { did, at } = await searchParams;
  const extras = listExtras(getDb());

  return (
    <>
      <FarmHeader scene="hills" title="Add something" />
      <main className={kitchen.page}>
        <Done of={`${did} ${at}`} className={kitchen.done}>
          {did === "removed" && "Removed from Extras."}
        </Done>
        <AddForm token={randomUUID()} />
        <Link href="/list" className={kitchen.link}>
          Done
        </Link>
        {extras.length > 0 && (
          <section className={kitchen.block}>
            <h2>Extras</h2>
            <ul className={kitchen.rows}>
              {extras.map((extra) => (
                <li key={extra.id} className={styles.extra}>
                  <MealSticker id={extraSticker(extra.name)} size="small" />
                  <span className={styles.what}>
                    <b>{capital(extra.name)}</b>
                    {extra.amount && <small>{extra.amount}</small>}
                  </span>
                  <form action={removeFromExtras.bind(null, extra.id)}>
                    <input
                      type="hidden"
                      name="made"
                      value={extra.createdAt.getTime()}
                    />
                    <button
                      type="submit"
                      className={kitchen.remove}
                      aria-label={`Remove ${extra.name}`}
                    >
                      Remove
                    </button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        )}
        <Foods />
      </main>
      <BottomNav current="list" />
    </>
  );
}
