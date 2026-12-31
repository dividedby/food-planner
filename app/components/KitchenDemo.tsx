"use client";

import { useState } from "react";
import { KitchenDoor } from "@/components/KitchenDoor";
import { KitchenInside, type KitchenPlace } from "@/components/KitchenInside";
import { PrimaryButton } from "@/components/PrimaryButton";
import { Peek, Shelves } from "./kitchenSample";
import styles from "./page.module.css";

export function KitchenDemo() {
  const [open, setOpen] = useState<KitchenPlace | null>(null);

  if (open) {
    return (
      <div className={styles.opened}>
        <div className={styles.openedInside}>
          <KitchenInside place={open} open>
            <Shelves place={open} />
          </KitchenInside>
        </div>
        <div className={styles.openedButtons}>
          <button
            type="button"
            className={styles.close}
            onClick={() => setOpen(null)}
          >
            Close
          </button>
          <PrimaryButton>
            {open === "freezer" ? "Freeze something" : "Add food"}
          </PrimaryButton>
        </div>
      </div>
    );
  }

  const door = (place: KitchenPlace) => (
    <KitchenDoor place={place} onOpen={() => setOpen(place)}>
      <Peek place={place} />
    </KitchenDoor>
  );

  return (
    <div className={styles.kitchen}>
      <div className={styles.freezerSpot}>{door("freezer")}</div>
      <div className={styles.fridgeSpot}>{door("fridge")}</div>
      <div className={styles.pantrySpot}>{door("pantry")}</div>
    </div>
  );
}
