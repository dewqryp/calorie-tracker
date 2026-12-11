export const MEALS = [
  { id: "breakfast", label: "Завтрак", time: "07:00 — 11:00" },
  { id: "lunch", label: "Обед", time: "11:00 — 16:00" },
  { id: "dinner", label: "Ужин", time: "16:00 — 21:00" },
  { id: "snack", label: "Перекус", time: "В любое время" },
] as const;

export type MealId = (typeof MEALS)[number]["id"];

export type FoodEntry = {
  id: string;
  name: string;
  portion: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  meal: MealId;
};

export type TrackerState = {
  version: 1;
  goal: number;
  entriesByDate: Record<string, FoodEntry[]>;
  demoDate: string | null;
};

export type NutritionTotals = Pick<
  FoodEntry,
  "calories" | "protein" | "carbs" | "fat"
>;
