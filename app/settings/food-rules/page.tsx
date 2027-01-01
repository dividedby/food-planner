import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { BottomNav } from "@/components/BottomNav";
import { FarmHeader } from "@/components/FarmHeader";
import { PrimaryButton } from "@/components/PrimaryButton";
import type { Kind } from "@/lib/allergy/check";
import { capital, CHOICES, ruleName } from "@/lib/allergy/choices";
import { getDb } from "@/lib/db/client";
import { getAllergies, getFoodsToAvoid } from "@/lib/db/household";
import { FOODS } from "@/lib/ingredients";
import { addChosen, addTyped, answerNone, removeRule } from "./actions";
import { AnotherFood } from "./AnotherFood";
import { Done } from "./Done";
import styles from "./food-rules.module.css";
import { whatHappened } from "./said";

export const metadata: Metadata = { title: "Allergies and foods to avoid" };

export default async function FoodRules({
  searchParams,
}: PageProps<"/settings/food-rules">) {
  await connection();
  const db = getDb();
  const allergies = getAllergies(db);
  const avoid = getFoodsToAvoid(db);
  const { did, list, key } = await searchParams;
  const told = [did, list, key].join(" ");
  const said = whatHappened({ did, list, key }, allergies, avoid);
  const status = (kind: Kind) =>
    said && list === kind ? (
      <Done of={told} className={styles.done}>
        {said}
      </Done>
    ) : null;

  return (
    <>
      <FarmHeader scene="hills" />
      <main className={styles.page}>
        <h1 className={styles.title}>Allergies and foods to avoid</h1>

        <section className={styles.block} aria-labelledby="allergies">
          <h2 id="allergies">Allergies</h2>
          {status("allergy")}
          {allergies?.length ? (
            <>
              <Rules kind="allergy" keys={allergies} />
              <p>Picnic checks recipes for these. Read the labels anyway.</p>
            </>
          ) : allergies ? (
            <p>
              <b>No allergies here.</b>
            </p>
          ) : (
            <>
              <p>
                <b>Not set.</b> Picnic isn’t checking recipes for allergies.
              </p>
              <form action={answerNone}>
                <button type="submit" className={styles.secondary}>
                  No allergies here
                </button>
              </form>
            </>
          )}
          <Choices kind="allergy" label="Add an allergy" taken={allergies} />
          <AnotherFood
            // A button or removal clears the last typed add's message.
            key={`another ${told}`}
            save={addTyped.bind(null, "allergy")}
            name="allergyFood"
            button="Add allergy"
          />
        </section>

        <section className={styles.block} aria-labelledby="avoid">
          <h2 id="avoid">Foods to avoid</h2>
          {status("avoid")}
          {avoid.length ? (
            <Rules kind="avoid" keys={avoid} />
          ) : (
            <p>None on the list.</p>
          )}
          <Choices
            kind="avoid"
            label="Add a food to avoid"
            taken={[...avoid, ...(allergies ?? [])]}
          />
          <AnotherFood
            key={`another ${told}`}
            save={addTyped.bind(null, "avoid")}
            name="avoidFood"
            button="Add food to avoid"
          />
        </section>

        <datalist id="known-foods">
          {FOODS.map((food) => (
            <option key={food.id} value={food.name} />
          ))}
        </datalist>
        <PrimaryButton href="/recipes">Back to recipes</PrimaryButton>
      </main>
      <BottomNav current="recipes" />
    </>
  );
}

/** What's on a list, each with its Remove. Removing an allergy asks first. */
function Rules({ kind, keys }: { kind: Kind; keys: string[] }) {
  return (
    <ul className={styles.rules}>
      {keys.map((key) => {
        const name = ruleName(key);
        // A key that means nothing here is shown as stored.
        const unknown = name === key;
        const label = (
          <>
            Remove <span className={styles.unseen}>{name}</span>
          </>
        );
        return (
          <li key={key}>
            <span className={styles.name}>
              <b>{unknown ? name : capital(name)}</b>
              {unknown && <small>Picnic isn’t checking for this.</small>}
            </span>
            {kind === "allergy" ? (
              <Link
                href={`/settings/food-rules/remove?key=${encodeURIComponent(key)}`}
                className={styles.remove}
              >
                {label}
              </Link>
            ) : (
              <form action={removeRule.bind(null, kind, key)}>
                <button type="submit" className={styles.remove}>
                  {label}
                </button>
              </form>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function Choices({
  kind,
  label,
  taken,
}: {
  kind: Kind;
  label: string;
  taken: string[] | null;
}) {
  const left = CHOICES[kind].filter((key) => !taken?.includes(key));
  if (!left.length) return null;
  return (
    <form action={addChosen.bind(null, kind)}>
      <div role="group" aria-label={label} className={styles.choices}>
        <span aria-hidden="true">{label}</span>
        {left.map((key) => (
          <button key={key} type="submit" name="key" value={key}>
            {capital(ruleName(key))}
          </button>
        ))}
      </div>
    </form>
  );
}
