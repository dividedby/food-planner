import { Basket } from "@/components/Basket";
import { IceCube } from "@/components/IceCube";
import type { KitchenPlace } from "@/components/KitchenInside";
import { KitchenShelf } from "@/components/KitchenShelf";
import { MealSticker } from "@/components/MealSticker";
import { ShelfFood } from "@/components/ShelfFood";
import { Tub } from "@/components/Tub";
import { frostLevel } from "@/lib/frost";
import type { StickerId } from "@/lib/stickers";

const TODAY = "2026-12-31";

type Food = {
  id: StickerId;
  name: string;
  day?: string;
  low?: boolean;
  held?: "basket" | "tub";
};

const SHELVES: Record<"fridge" | "pantry", Food[][]> = {
  fridge: [
    [
      { id: "egg-carton", name: "Eggs" },
      { id: "milk-jug", name: "Milk", day: "by Thu" },
      { id: "orange-juice", name: "Juice" },
      { id: "yogurt", name: "Yogurt" },
    ],
    [
      { id: "chicken-tray", name: "Chicken", day: "by Wed" },
      { id: "deli-pack", name: "Ham" },
      { id: "shredded-cheese", name: "Cheese", low: true },
      { id: "butter-box", name: "Butter" },
    ],
    [
      { id: "strawberry-box", name: "Berries", day: "by Fri" },
      { id: "mushroom-box", name: "Mushroom" },
      { id: "salad-bag", name: "Spinach", day: "by Wed" },
      { id: "hummus", name: "Hummus" },
    ],
    [
      { id: "peppers", name: "Peppers", day: "by Tue", held: "tub" },
      { id: "lettuce", name: "Lettuce", held: "tub" },
      { id: "lemon-lime", name: "Limes", low: true, held: "tub" },
      { id: "fresh-herbs", name: "Cilantro", day: "by Wed", held: "tub" },
    ],
  ],
  pantry: [
    [
      { id: "bananas", name: "Bananas", day: "by Sat", held: "basket" },
      { id: "potatoes", name: "Potatoes", held: "basket" },
      { id: "onions", name: "Onions", low: true, held: "basket" },
      { id: "garlic", name: "Garlic", held: "basket" },
    ],
    [
      { id: "flour-sack", name: "Flour" },
      { id: "rice-sack", name: "Rice", low: true },
      { id: "dry-pasta", name: "Pasta" },
      { id: "cracker-box", name: "Crackers" },
    ],
    [
      { id: "canned-tomatoes", name: "Tomatoes" },
      { id: "canned-corn", name: "Corn" },
      { id: "broth", name: "Broth", low: true },
      { id: "canned-tuna", name: "Tuna" },
    ],
    [
      { id: "vegetable-oil", name: "Oil" },
      { id: "soy-sauce", name: "Soy sauce" },
      { id: "pasta-sauce", name: "Marinara" },
      { id: "honey", name: "Honey" },
    ],
  ],
};

const FREEZER: {
  heading: string;
  foods: { id: StickerId; name: string; day: string; frozenOn: string }[];
}[] = [
  {
    heading: "Use these first",
    foods: [
      {
        id: "strawberries",
        name: "Berries, 1 bag",
        day: "Nov 22",
        frozenOn: "2026-11-22",
      },
      {
        id: "broth",
        name: "Broth, 3 cups",
        day: "Nov 30",
        frozenOn: "2026-11-30",
      },
    ],
  },
  {
    heading: "A few weeks",
    foods: [
      {
        id: "peas",
        name: "Peas, 2 bags",
        day: "Dec 6",
        frozenOn: "2026-12-06",
      },
      {
        id: "chili",
        name: "Chili, 2 bowls",
        day: "Dec 11",
        frozenOn: "2026-12-11",
      },
      {
        id: "salmon",
        name: "Salmon, 2",
        day: "Dec 14",
        frozenOn: "2026-12-14",
      },
    ],
  },
  {
    heading: "Just frozen",
    foods: [
      {
        id: "ground-beef",
        name: "Beef, 2 lb",
        day: "Dec 20",
        frozenOn: "2026-12-20",
      },
      {
        id: "bread",
        name: "Bread, 1 loaf",
        day: "Dec 27",
        frozenOn: "2026-12-27",
      },
      {
        id: "chicken",
        name: "Thighs, 4",
        day: "Dec 28",
        frozenOn: "2026-12-28",
      },
    ],
  },
];

function picture(food: Food, size: number) {
  if (food.held === "basket") {
    return <Basket stickerId={food.id} size={size + 3} />;
  }
  if (food.held === "tub") {
    return <Tub stickerId={food.id} size={size + 1} />;
  }
  return <MealSticker id={food.id} size={size} />;
}

/** Every shelf of one place, with names. */
export function Shelves({ place }: { place: KitchenPlace }) {
  if (place === "freezer") {
    return FREEZER.map((group) => (
      <KitchenShelf key={group.heading} heading={group.heading}>
        {group.foods.map((food) => (
          <ShelfFood
            key={food.name}
            name={food.name}
            day={food.day}
            picture={
              <IceCube
                stickerId={food.id}
                frost={frostLevel(food.frozenOn, TODAY)}
                size={62}
              />
            }
          />
        ))}
      </KitchenShelf>
    ));
  }
  return SHELVES[place].map((foods) => (
    <KitchenShelf key={foods[0].name}>
      {foods.map((food) => (
        <ShelfFood
          key={food.name}
          name={food.name}
          day={food.day}
          low={food.low}
          picture={picture(food, 46)}
        />
      ))}
    </KitchenShelf>
  ));
}

/** What shows as a door swings open: pictures only. */
export function Peek({ place }: { place: KitchenPlace }) {
  if (place === "freezer") {
    return (
      <KitchenShelf>
        {FREEZER[2].foods.slice(0, 2).map((food) => (
          <IceCube key={food.name} stickerId={food.id} frost={0} size={38} />
        ))}
      </KitchenShelf>
    );
  }
  const shelves =
    place === "fridge" ? SHELVES.fridge.slice(0, 3) : SHELVES.pantry;
  return shelves.map((foods) => (
    <KitchenShelf key={foods[0].name}>
      {foods.slice(0, 3).map((food) => (
        <div key={food.name}>{picture(food, place === "fridge" ? 32 : 34)}</div>
      ))}
    </KitchenShelf>
  ));
}
