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

export type PersonalProfile = {
  displayName: string;
  age: number | null;
  heightCm: number | null;
  currentWeightKg: number | null;
  sex: "female" | "male" | "unspecified";
  activityLevel: "sedentary" | "light" | "moderate" | "high" | "very_high";
  weightGoal: "maintain" | "lose" | "gain";
  calorieGoal: number;
  proteinGoal: number;
  carbsGoal: number;
  fatGoal: number;
};

export type NutritionFood = {
  id: string;
  name: string;
  category: string;
  source: string;
  portion: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

export type WeightMeasurement = {
  id: string;
  date: string;
  weightKg: number;
};

export type SavedRecipeIngredient = {
  food: NutritionFood;
  portionGrams: number;
};

export type SavedRecipe = {
  id: string;
  name: string;
  servings: number;
  ingredients: SavedRecipeIngredient[];
};

export type PersonalData = {
  profile: PersonalProfile;
  foods: NutritionFood[];
  favorites: NutritionFood[];
  recipes: SavedRecipe[];
  weights: WeightMeasurement[];
  theme: "light" | "dark";
};
