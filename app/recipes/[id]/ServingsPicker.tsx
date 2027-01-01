import Form from "next/form";
import Link from "next/link";
import { MOST, sizeQuery, TIMES, type Size } from "@/lib/recipes/size";
import styles from "../recipes.module.css";

/**
 * How many we're cooking for today: links and a GET form, so the size is only in
 * the address and it works before JavaScript loads.
 */
export function ServingsPicker({
  href,
  servings,
  size,
}: {
  /** The recipe's page */
  href: string;
  /** What our version says it makes */
  servings?: number;
  size?: Size;
}) {
  const choice = (label: string | number, to?: Size, current?: boolean) => (
    <li key={label}>
      <Link
        href={to ? `${href}?${sizeQuery(to)}` : href}
        replace
        scroll={false}
        aria-current={current ? "true" : undefined}
      >
        {label}
      </Link>
    </li>
  );

  if (!servings) {
    const picked = size && "x" in size ? size.x : undefined;
    const [half, ...more] = (Object.keys(TIMES) as (keyof typeof TIMES)[]).map(
      (x) => choice(TIMES[x].label, { x }, picked === x),
    );
    return (
      <div role="group" aria-labelledby="sizes" className={styles.sizes}>
        <p id="sizes">This recipe doesn’t say how many it serves.</p>
        <ul>
          {half}
          {choice("As written", undefined, !picked)}
          {more}
        </ul>
      </div>
    );
  }

  const people = size && "for" in size ? size.for : servings;
  // What the recipe makes is the "As written" choice, so it isn't listed twice.
  const numbers = [...new Set([2, 3, 4, people])]
    .filter((number) => number !== servings)
    .sort((a, b) => a - b);

  return (
    <div role="group" aria-labelledby="sizes" className={styles.sizes}>
      <p id="sizes">Cooking for</p>
      <ul>
        {numbers.map((number) =>
          choice(number, { for: number }, number === people),
        )}
        {choice(`As written (${servings})`, undefined, people === servings)}
      </ul>
      <Form action={href} replace scroll={false} className={styles.another}>
        <label>
          Another number
          {/* The key empties it once the size has changed. */}
          <input
            key={people}
            type="number"
            name="for"
            min={1}
            max={MOST}
            required
            className={styles.input}
          />
        </label>
        <button type="submit" className={styles.secondary}>
          Show
        </button>
      </Form>
    </div>
  );
}
