import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { capital } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { getFrozen } from "@/lib/db/kitchen";
import { showAmount, showQuantity, UNITS } from "@/lib/kitchen/freezer";
import { shortDay } from "@/lib/kitchen/use-soon";
import { today } from "@/lib/today";
import { saveFrozen, usedItAll } from "../../actions";
import { Cube } from "../../Cube";
import styles from "../../kitchen.module.css";
import { frozenHappened } from "../../said";
import { frozenWasField } from "../../was";
import { FreezerForm } from "../FreezerForm";

export const metadata: Metadata = { title: "Frozen food" };

export default async function Frozen({
  params,
  searchParams,
}: PageProps<"/kitchen/freezer/[id]">) {
  await connection();
  const { id } = await params;
  const food = /^\d{1,9}$/.test(id)
    ? getFrozen(getDb(), Number(id))
    : undefined;
  if (!food) notFound();
  const { did } = await searchParams;
  const day = today();
  const { quantity, unit, frozenOn } = food;
  // New with each page sent, also when a save leaves it all as it was: the
  // message is said again, and an old error doesn't outlive the save.
  const sent = randomUUID();

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        <Done of={sent} className={styles.done}>
          {frozenHappened(did, food, day)}
        </Done>
        <div className={styles.food}>
          <Cube food={food} today={day} size={96} />
          <h1>{capital(food.name)}</h1>
          <p>
            {showAmount(quantity, unit)}, frozen {shortDay(frozenOn, day)}
          </p>
        </div>

        <div className={styles.block}>
          <FreezerForm
            key={sent}
            save={saveFrozen.bind(null, food.id)}
            permalink={`/kitchen/freezer/${food.id}`}
            units={UNITS}
            initial={{
              amount: showQuantity(quantity),
              unit: unit ?? "",
              day: frozenOn,
            }}
            button="Save"
            quiet
          >
            {frozenWasField(food)}
          </FreezerForm>
        </div>

        <form action={usedItAll.bind(null, food.id)} className={styles.form}>
          {frozenWasField(food)}
          <button type="submit" className={styles.secondary}>
            Used it all
          </button>
        </form>
        <PrimaryButton href="/kitchen/freezer">
          Back to the freezer
        </PrimaryButton>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
