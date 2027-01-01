import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import kitchen from "@/app/kitchen/kitchen.module.css";
import list from "@/app/recipes/recipes.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getDb } from "@/lib/db/client";
import { getHousehold } from "@/lib/db/household";
import { saveDinnerTime } from "./actions";
import { whatHappened } from "./said";

export const metadata: Metadata = { title: "Dinner time" };

export default async function DinnerTime({
  searchParams,
}: PageProps<"/settings/dinner-time">) {
  await connection();
  const { dinnerTime } = getHousehold(getDb());
  const { saved, at } = await searchParams;
  const told = [saved, at].join(" ");

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={kitchen.page}>
        <h1 className={kitchen.title}>Dinner time</h1>
        <Done of={told} className={kitchen.done}>
          {whatHappened(saved, dinnerTime)}
        </Done>
        <p>
          A dinner that takes more than an hour says when to start it, counted
          back from this time.
        </p>
        <p>You can skip this. Picnic doesn’t assume a time.</p>
        {/* Made anew after a save, and never refilled on Back. */}
        <form
          key={`${told} ${dinnerTime}`}
          action={saveDinnerTime}
          autoComplete="off"
          className={list.form}
        >
          <label className={list.field}>
            We eat at
            <input
              type="time"
              name="time"
              required
              defaultValue={dinnerTime ?? ""}
              className={list.input}
            />
          </label>
          <PrimaryButton type="submit">Save</PrimaryButton>
          {dinnerTime && (
            <button
              type="submit"
              name="clear"
              value="yes"
              formNoValidate
              className={list.secondary}
            >
              No set time
            </button>
          )}
        </form>
        <Link href="/plan" className={kitchen.link}>
          Back to the week
        </Link>
      </main>
      <BottomNav current="plan" />
    </>
  );
}
