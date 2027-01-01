import type { Metadata } from "next";
import { connection } from "next/server";
import kitchen from "@/app/kitchen/kitchen.module.css";
import { Done } from "@/app/settings/food-rules/Done";
import { BottomNav } from "@/components/BottomNav";
import { ChoiceRadio } from "@/components/ChoiceRadio";
import { FarmHeader } from "@/components/FarmHeader";
import { MealSticker } from "@/components/MealSticker";
import { PrimaryButton } from "@/components/PrimaryButton";
import { getDb } from "@/lib/db/client";
import { getGear } from "@/lib/db/household";
import { GEAR, GEAR_KEYS, gearUse, USES } from "@/lib/gear";
import { saveGear } from "./actions";
import styles from "./gear.module.css";
import { whatHappened } from "./said";

export const metadata: Metadata = { title: "Kitchen gear" };

export default async function KitchenGear({
  searchParams,
}: PageProps<"/settings/gear">) {
  await connection();
  const stored = getGear(getDb());
  const { saved, at } = await searchParams;
  const shown = Object.fromEntries(
    GEAR_KEYS.map((key) => [key, gearUse(stored, key)]),
  );
  const was = JSON.stringify(shown);
  const told = [saved, at].join(" ");

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={kitchen.page}>
        <h1 className={kitchen.title}>Kitchen gear</h1>
        <Done of={told} className={kitchen.done}>
          {whatHappened(saved, stored)}
        </Done>
        <p>
          A night’s page already notes <b>Ask first</b> and <b>Don’t have</b>{" "}
          gear. When Picnic plans your week, it’ll use <b>A lot</b> most and{" "}
          <b>Sometimes</b> less, check with you before <b>Ask first</b>, and
          work around what you <b>Don’t have</b>.
        </p>
        <p>
          You can skip this. Picnic starts with an oven, a stovetop and a sheet
          pan, and asks first about the rest.
        </p>
        {/* Made anew after a save, or the radios and what the form says it
            showed could part ways. Without autoComplete="off", Back does the
            same: Chrome puts old answers back beside a new `was`. */}
        <form
          key={`${told} ${was}`}
          action={saveGear}
          autoComplete="off"
          className={styles.form}
        >
          <input type="hidden" name="was" value={was} />
          {GEAR_KEYS.map((key) => (
            <fieldset key={key} className={styles.piece}>
              <legend className={styles.name}>
                <MealSticker id={key} size="small" />
                {GEAR[key]}
              </legend>
              <div className={styles.answers}>
                {Object.entries(USES).map(([use, label]) => (
                  <ChoiceRadio
                    key={use}
                    name={key}
                    value={use}
                    label={label}
                    defaultChecked={shown[key] === use}
                  />
                ))}
              </div>
            </fieldset>
          ))}
          <div className={kitchen.bar}>
            <div className={kitchen.grow}>
              <PrimaryButton type="submit">Save</PrimaryButton>
            </div>
          </div>
        </form>
      </main>
      <BottomNav current="kitchen" />
    </>
  );
}
