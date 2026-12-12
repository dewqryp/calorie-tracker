import { DEFAULT_PROFILE } from "./nutrition";
import type {
  NutritionFood,
  PersonalData,
  PersonalProfile,
  SavedRecipe,
  WeightMeasurement,
} from "./types";

export const PERSONAL_STORAGE_KEY = "emko-personal-v1";

export function createPersonalData(): PersonalData {
  return {
    profile: { ...DEFAULT_PROFILE },
    foods: [],
    favorites: [],
    recipes: [],
    weights: [],
    theme: "light",
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isNullableNumber(value: unknown): value is number | null {
  return value === null || isFiniteNumber(value);
}

function isProfile(value: unknown): value is PersonalProfile {
  if (typeof value !== "object" || value === null) return false;
  const profile = value as Record<string, unknown>;
  return (
    typeof profile.displayName === "string" &&
    isNullableNumber(profile.age) &&
    isNullableNumber(profile.heightCm) &&
    isNullableNumber(profile.currentWeightKg) &&
    ["female", "male", "unspecified"].includes(String(profile.sex)) &&
    ["sedentary", "light", "moderate", "high", "very_high"].includes(
      String(profile.activityLevel),
    ) &&
    ["maintain", "lose", "gain"].includes(String(profile.weightGoal)) &&
    isFiniteNumber(profile.calorieGoal) &&
    profile.calorieGoal > 0 &&
    isFiniteNumber(profile.proteinGoal) &&
    profile.proteinGoal >= 0 &&
    isFiniteNumber(profile.carbsGoal) &&
    profile.carbsGoal >= 0 &&
    isFiniteNumber(profile.fatGoal) &&
    profile.fatGoal >= 0
  );
}

function isNutritionFood(value: unknown): value is NutritionFood {
  if (typeof value !== "object" || value === null) return false;
  const food = value as Record<string, unknown>;
  return (
    typeof food.id === "string" &&
    typeof food.name === "string" &&
    food.name.trim().length > 0 &&
    typeof food.category === "string" &&
    typeof food.source === "string" &&
    isFiniteNumber(food.portion) &&
    food.portion > 0 &&
    isFiniteNumber(food.calories) &&
    food.calories >= 0 &&
    isFiniteNumber(food.protein) &&
    food.protein >= 0 &&
    isFiniteNumber(food.carbs) &&
    food.carbs >= 0 &&
    isFiniteNumber(food.fat) &&
    food.fat >= 0
  );
}

function isWeightMeasurement(value: unknown): value is WeightMeasurement {
  if (typeof value !== "object" || value === null) return false;
  const measurement = value as Record<string, unknown>;
  return (
    typeof measurement.id === "string" &&
    typeof measurement.date === "string" &&
    isFiniteNumber(measurement.weightKg) &&
    measurement.weightKg >= 25 &&
    measurement.weightKg <= 350
  );
}

function isSavedRecipe(value: unknown): value is SavedRecipe {
  if (typeof value !== "object" || value === null) return false;
  const recipe = value as Record<string, unknown>;
  return (
    typeof recipe.id === "string" &&
    typeof recipe.name === "string" &&
    recipe.name.trim().length > 0 &&
    isFiniteNumber(recipe.servings) &&
    recipe.servings > 0 &&
    Array.isArray(recipe.ingredients) &&
    recipe.ingredients.length > 0 &&
    recipe.ingredients.every((ingredient) => {
      if (typeof ingredient !== "object" || ingredient === null) return false;
      const item = ingredient as Record<string, unknown>;
      return (
        isNutritionFood(item.food) &&
        isFiniteNumber(item.portionGrams) &&
        item.portionGrams > 0
      );
    })
  );
}

function isPersonalData(value: unknown): value is PersonalData {
  if (typeof value !== "object" || value === null) return false;
  const data = value as Record<string, unknown>;
  return (
    isProfile(data.profile) &&
    Array.isArray(data.foods) &&
    data.foods.every(isNutritionFood) &&
    Array.isArray(data.favorites) &&
    data.favorites.every(isNutritionFood) &&
    Array.isArray(data.recipes) &&
    data.recipes.every(isSavedRecipe) &&
    Array.isArray(data.weights) &&
    data.weights.every(isWeightMeasurement) &&
    (data.theme === "light" || data.theme === "dark")
  );
}

export function loadPersonalData(
  storage: Pick<Storage, "getItem" | "setItem">,
): PersonalData {
  const saved = storage.getItem(PERSONAL_STORAGE_KEY);
  if (saved === null) {
    const initial = createPersonalData();
    storage.setItem(PERSONAL_STORAGE_KEY, JSON.stringify(initial));
    return initial;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(saved);
  } catch {
    throw new Error("Сохранённые настройки профиля повреждены.");
  }
  if (!isPersonalData(parsed)) {
    throw new Error("Формат сохранённых настроек не поддерживается.");
  }
  return parsed;
}

export function savePersonalData(
  storage: Pick<Storage, "setItem">,
  data: PersonalData,
): void {
  storage.setItem(PERSONAL_STORAGE_KEY, JSON.stringify(data));
}
