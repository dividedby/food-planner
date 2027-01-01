import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { getItem } from "@/lib/db/kitchen";
import { UNITS } from "@/lib/kitchen/freezer";
import { today } from "@/lib/today";
import { freezeFromShelf } from "../../../actions";
import { FreezerForm } from "../../../freezer/FreezerForm";
import styles from "../../../kitchen.module.css";
import { Picture } from "../../../Picture";
import { whatHappened } from "../../../said";
import { wasField } from "../../../was";

export const metadata: Metadata = { title: "Freeze some" };

export default async function FreezeSome({
  params,
  searchParams,
}: PageProps<"/kitchen/item/[id]/freeze">) {
  await connection();
  const { id } = await params;
  const item = /^\d{1,9}$/.test(id) ? getItem(getDb(), Number(id)) : undefined;
  if (!item) notFound();
  if (item.level === "out") {
    redirect(`/kitchen/${item.place}?did=nofreeze&id=${item.id}`);
  }
  const { did } = await searchParams;
  const day = today();
  const shown = `${item.level} ${item.useBy} ${item.useBySetByHand}`;

  return (
    <>
      <FarmHeader scene="hills" title="Freeze some" />
      <main className={styles.page}>
        <Done of={`${did} ${shown}`} className={styles.done}>
          {whatHappened(did, item, item.place, day)}
        </Done>
        <div className={styles.food}>
          <Picture name={item.name} place={item.place} size={72} />
          <h2>{capital(item.name)}</h2>
          <p>In the {item.place}</p>
        </div>
        <FreezerForm
          key={shown}
          save={freezeFromShelf.bind(null, item.id)}
          permalink={`/kitchen/item/${item.id}/freeze`}
          token={randomUUID()}
          units={UNITS}
          initial={{ day, left: "have" }}
          left={item.place}
          button="Freeze it"
        >
          {wasField(item)}
        </FreezerForm>
        <Link href={`/kitchen/item/${item.id}`} className={styles.link}>
          Back without freezing
        </Link>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
