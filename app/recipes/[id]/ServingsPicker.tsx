import Form from "next/form";
import Link from "next/link";
import { MOST, sizeQuery, TIMES, type Size } from "@/lib/recipes/size";
import styles from "../recipes.module.css";

/**
 * How many we're cooking for today: links and a GET form, so a pick is only in
 * the address and it works before JavaScript loads. The bare address is the size
 * kept for our version, or else as written.
 */
export function ServingsPicker({
  href,
  servings,
  size,
  ours,
}: {
  /** The recipe's page */
  href: string;
  /** What our version says it makes */
  servings?: number;
  /** The size shown */
  size?: Size;
  /** How many we make it for, when our version says */
  ours?: number;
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
  const numbers = [...new Set([2, 3, 4, ours ?? servings, people])]
    .filter((number) => number !== servings)
    .sort((a, b) => a - b);

  const numbered = (label: string | number, number: number) =>
    choice(
      number === ours ? `${label}, ours` : label,
      number === (ours ?? servings) ? undefined : { for: number },
      number === people,
    );

  return (
    <div role="group" aria-labelledby="sizes" className={styles.sizes}>
      <p id="sizes">Cooking for</p>
      <ul>
        {numbers.map((number) => numbered(number, number))}
        {numbered(`As written (${servings})`, servings)}
      </ul>
      <Form action={href} replace scroll={false} className={styles.another}>
        <label>
          Another number
          <input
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
