import type { FoodEntry, TrackerState } from "./types";

export function createDemoState(date: string): TrackerState {
  const entries: FoodEntry[] = [
    {
      id: "demo-oatmeal",
      name: "Овсяная каша с бананом",
      portion: 280,
      calories: 340,
      protein: 11,
      carbs: 58,
      fat: 8,
      meal: "breakfast",
    },
    {
      id: "demo-yogurt",
      name: "Греческий йогурт",
      portion: 150,
      calories: 130,
      protein: 15,
      carbs: 9,
      fat: 4,
      meal: "breakfast",
    },
    {
      id: "demo-chicken",
      name: "Курица с рисом и овощами",
      portion: 320,
      calories: 520,
      protein: 38,
      carbs: 62,
      fat: 12,
      meal: "lunch",
    },
    {
      id: "demo-apple",
      name: "Яблоко",
      portion: 180,
      calories: 95,
      protein: 1,
      carbs: 25,
      fat: 0,
      meal: "snack",
    },
    {
      id: "demo-salad",
      name: "Салат с яйцом и авокадо",
      portion: 240,
      calories: 335,
      protein: 15,
      carbs: 18,
      fat: 22,
      meal: "dinner",
    },
  ];

  return {
    version: 1,
    goal: 2000,
    entriesByDate: { [date]: entries },
    demoDate: date,
  };
}
