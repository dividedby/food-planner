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
import { isToken } from "@/lib/db/list";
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
  const { did, from, undo } = await searchParams;
  // Opened from the List, it goes back there, with the check-off's token so
  // the other offers and Undo are still there. No other `from` counts.
  const fromList = from === "list";
  const token = fromList && isToken(undo) ? undo : "";
  const list = (said: string) =>
    token ? `/list?${said}&undo=${token}` : `/list?${said}`;

  const item = /^\d{1,9}$/.test(id) ? getItem(getDb(), Number(id)) : undefined;
  if (!item) {
    if (fromList) redirect(list("did=freeze-gone"));
    notFound();
  }
  if (item.level === "out") {
    redirect(
      fromList
        ? list(`did=freeze-out&id=${item.id}`)
        : `/kitchen/${item.place}?did=nofreeze&id=${item.id}`,
    );
  }
  const query = new URLSearchParams({
    from: "list",
    ...(token && { undo: token }),
  });
  const back = token ? list("did=checked") : "/list";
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
          permalink={`/kitchen/item/${item.id}/freeze${fromList ? `?${query}` : ""}`}
          token={randomUUID()}
          units={UNITS}
          initial={{ day, left: "have" }}
          left={item.place}
          button="Freeze it"
        >
          {wasField(item)}
          {fromList && <input type="hidden" name="from" value="list" />}
          {token && <input type="hidden" name="undo" value={token} />}
        </FreezerForm>
        <Link
          href={fromList ? back : `/kitchen/item/${item.id}`}
          className={styles.link}
        >
          Back without freezing
        </Link>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
