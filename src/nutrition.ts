import type {
  FoodEntry,
  NutritionFood,
  NutritionTotals,
  PersonalProfile,
} from "./types";

export const NUTRIENT_GOALS = {
  protein: 110,
  carbs: 220,
  fat: 70,
} as const;

export const DEFAULT_PROFILE: PersonalProfile = {
  displayName: "",
  age: null,
  heightCm: null,
  currentWeightKg: null,
  sex: "unspecified",
  activityLevel: "moderate",
  weightGoal: "maintain",
  calorieGoal: 2000,
  proteinGoal: NUTRIENT_GOALS.protein,
  carbsGoal: NUTRIENT_GOALS.carbs,
  fatGoal: NUTRIENT_GOALS.fat,
};

const ACTIVITY_MULTIPLIERS: Record<PersonalProfile["activityLevel"], number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  high: 1.725,
  very_high: 1.9,
};

export function scaleNutrition(
  food: Pick<NutritionFood, "calories" | "protein" | "carbs" | "fat">,
  portionGrams: number,
): NutritionTotals {
  const factor = Math.max(0, portionGrams) / 100;
  const round = (value: number) => Math.round(value * factor * 10) / 10;
  return {
    calories: round(food.calories),
    protein: round(food.protein),
    carbs: round(food.carbs),
    fat: round(food.fat),
  };
}

export function calculateCalorieSuggestion(
  profile: PersonalProfile,
): number | null {
  const { age, currentWeightKg, heightCm, sex } = profile;
  if (age === null || currentWeightKg === null || heightCm === null) return null;
  if (sex === "unspecified") return null;

  const base =
    10 * currentWeightKg +
    6.25 * heightCm -
    5 * age +
    (sex === "male" ? 5 : -161);
  const adjustment =
    profile.weightGoal === "lose"
      ? -300
      : profile.weightGoal === "gain"
        ? 300
        : 0;
  const estimate =
    base * ACTIVITY_MULTIPLIERS[profile.activityLevel] + adjustment;
  return Math.max(1000, Math.round(estimate / 50) * 50);
}

export function sumNutrition(entries: FoodEntry[]): NutritionTotals {
  return entries.reduce<NutritionTotals>(
    (totals, entry) => ({
      calories: totals.calories + entry.calories,
      protein: totals.protein + entry.protein,
      carbs: totals.carbs + entry.carbs,
      fat: totals.fat + entry.fat,
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0 },
  );
}

export function progressPercent(value: number, goal: number): number {
  if (goal <= 0) return 0;
  return Math.min(Math.max((value / goal) * 100, 0), 100);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 1 }).format(
    value,
  );
}

export function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function shiftDate(key: string, days: number): string {
  const [year, month, day] = key.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return dateKey(date);
}

export function formatDate(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Intl.DateTimeFormat("ru-RU", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(year, month - 1, day));
}
