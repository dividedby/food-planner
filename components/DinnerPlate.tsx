import type { StickerId } from "@/lib/stickers";
import { MealSticker } from "./MealSticker";
import styles from "./DinnerPlate.module.css";

export function DinnerPlate({
  stickerId,
  day,
  name,
  foods,
  have,
  onCheck,
  onDrop,
  onAddAll,
}: {
  stickerId: StickerId;
  day: string;
  name: string;
  /** Only what to buy */
  foods: { stickerId: StickerId; name: string; amount: string }[];
  have: string[];
  onCheck?: (food: string) => void;
  onDrop?: () => void;
  onAddAll?: () => void;
}) {
  return (
    <div className={styles.plate}>
      <div className={styles.head}>
        <MealSticker id={stickerId} size={38} />
        <div className={styles.dinner}>
          <span className={styles.quiet}>{day}</span>
          <h3 className={styles.name}>{name}</h3>
        </div>
        <button
          type="button"
          className={styles.drop}
          aria-label={`Drop ${name}`}
          onClick={onDrop}
        >
          Drop
        </button>
        <button
          type="button"
          className={styles.addAll}
          aria-label={`Add all for ${name}`}
          onClick={onAddAll}
        >
          Add all
        </button>
      </div>
      <ul className={styles.foods}>
        {foods.map((food) => (
          <li key={food.name}>
            <button
              type="button"
              className={styles.food}
              onClick={onCheck && (() => onCheck(food.name))}
            >
              <MealSticker id={food.stickerId} size={34} />
              <b>{food.name}</b>
              <span className={styles.quiet}>{food.amount}</span>
            </button>
          </li>
        ))}
      </ul>
      {have.length > 0 && (
        <p className={styles.quiet}>Already have: {have.join(", ")}</p>
      )}
    </div>
  );
}
