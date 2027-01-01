import styles from "./Hearts.module.css";

/** A rating's hearts. Never read out: its word always goes with it. */
export function Hearts({ count }: { count: number }) {
  return (
    <span className={styles.hearts} aria-hidden="true">
      {Array.from({ length: count }, (_, n) => (
        <svg key={n} viewBox="0 0 20 20">
          <path d="M10 18C2 12 0 8 2 4.5 4 1 8.5 2 10 5c1.5-3 6-4 8-.5C20 8 18 12 10 18z" />
        </svg>
      ))}
    </span>
  );
}
