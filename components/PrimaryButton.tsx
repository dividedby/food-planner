import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./PrimaryButton.module.css";

export function PrimaryButton({
  children,
  onClick,
  href,
  type = "button",
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  /** Makes it a link that looks the same */
  href?: string;
  type?: "button" | "submit";
  /** While a form is being sent */
  disabled?: boolean;
}) {
  if (href) {
    return (
      <Link href={href} className={styles.button}>
        {children}
      </Link>
    );
  }
  return (
    <button
      type={type}
      className={styles.button}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
