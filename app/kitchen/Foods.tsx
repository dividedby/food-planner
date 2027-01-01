import { FOODS } from "@/lib/ingredients";

/** The foods Picnic knows, offered under a "What food?" box. */
export function Foods() {
  return (
    <datalist id="kitchen-foods">
      {FOODS.map((food) => (
        <option key={food.id} value={food.name} />
      ))}
    </datalist>
  );
}
