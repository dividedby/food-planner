import styles from "./StateChip.module.css";

const WORDS = { buy: "Buy", low: "Low", have: "Have" };

export function StateChip({ state }: { state: keyof typeof WORDS }) {
  return (
    <span className={`${styles.chip} ${styles[state]}`}>{WORDS[state]}</span>
  );
}
