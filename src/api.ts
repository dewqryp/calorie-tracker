import type { FoodEntry, TrackerState } from "./types";

export type Account = {
  id: string;
  email: string;
};

export type AuthResult = {
  user: Account;
  created: boolean;
};

export type DaySnapshot = {
  date: string;
  goal: number;
  entries: FoodEntry[];
};

export type FoodCatalogItem = {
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

export type FoodCatalogPage = {
  foods: FoodCatalogItem[];
  categories: string[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export type UserProfile = {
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

export type UserFoodItem = FoodCatalogItem & {
  favorite: boolean;
};

export type WeightMeasurement = {
  id: string;
  date: string;
  weightKg: number;
};

export type NutritionHistoryDay = {
  date: string;
  goal: number;
  entryCount: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

export type RecipeIngredientInput = {
  catalogFoodId?: string;
  userFoodId?: string;
  portionGrams: number;
};

export type RecipeIngredient = {
  id: string;
  foodId: string;
  name: string;
  source: string;
  category: string;
  portionGrams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
};

export type Recipe = {
  id: string;
  name: string;
  servings: number;
  portion: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  ingredients: RecipeIngredient[];
};

export type RecipeInput = {
  name: string;
  servings: number;
  ingredients: RecipeIngredientInput[];
};

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    ...init,
    credentials: "same-origin",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });

  if (response.status === 204) return undefined as T;

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    if (response.ok) {
      throw new ApiError("Сервер вернул ответ в неверном формате.", response.status);
    }
    body = null;
  }
  if (!response.ok) {
    const message =
      typeof body === "object" &&
      body !== null &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : "Не удалось связаться с сервером.";
    throw new ApiError(message, response.status);
  }
  return body as T;
}

export async function getCurrentAccount(): Promise<Account | null> {
  try {
    const result = await request<{ user: Account }>("/auth/me");
    return result.user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

export function registerAccount(email: string, password: string) {
  return request<AuthResult>("/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function loginAccount(email: string, password: string) {
  return request<AuthResult>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
}

export function logoutAccount() {
  return request<void>("/auth/logout", { method: "POST" });
}

export function getDay(date: string) {
  return request<DaySnapshot>(`/tracker?date=${encodeURIComponent(date)}`);
}

export async function getProfile() {
  const result = await request<{ profile: UserProfile }>("/profile");
  return result.profile;
}

export async function saveProfile(profile: UserProfile) {
  const result = await request<{ profile: UserProfile }>("/profile", {
    method: "PUT",
    body: JSON.stringify(profile),
  });
  return result.profile;
}

export async function getWeightHistory() {
  const result = await request<{ measurements: WeightMeasurement[] }>("/weight");
  return result.measurements;
}

export async function saveWeightMeasurement(date: string, weightKg: number) {
  const result = await request<{ measurement: WeightMeasurement }>("/weight", {
    method: "PUT",
    body: JSON.stringify({ date, weightKg }),
  });
  return result.measurement;
}

export function removeWeightMeasurement(date: string) {
  return request<void>(`/weight/${encodeURIComponent(date)}`, { method: "DELETE" });
}

export async function getNutritionHistory(from: string, to: string) {
  const params = new URLSearchParams({ from, to });
  const result = await request<{ days: NutritionHistoryDay[] }>(
    `/tracker/history?${params.toString()}`,
  );
  return result.days;
}

export async function getPersonalFoods() {
  const result = await request<{ foods: UserFoodItem[] }>("/user-foods");
  return result.foods;
}

export async function createPersonalFood(
  food: Omit<FoodCatalogItem, "id" | "source" | "portion">,
) {
  const result = await request<{ food: FoodCatalogItem }>("/user-foods", {
    method: "POST",
    body: JSON.stringify(food),
  });
  return result.food;
}

export async function updatePersonalFood(
  id: string,
  food: Omit<FoodCatalogItem, "id" | "source" | "portion">,
) {
  const result = await request<{ food: FoodCatalogItem }>(
    `/user-foods/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      body: JSON.stringify(food),
    },
  );
  return result.food;
}

export function removePersonalFood(id: string) {
  return request<void>(`/user-foods/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export async function getFoodFavorites() {
  const result = await request<{ foods: FoodCatalogItem[] }>("/favorites");
  return result.foods;
}

export function setFoodFavorite(
  foodId: string,
  source: "catalog" | "custom",
  favorite: boolean,
) {
  return request<{ foodId: string; source: string; favorite: boolean }>(
    "/favorites",
    {
      method: "PUT",
      body: JSON.stringify({ foodId, source, favorite }),
    },
  );
}

export async function getRecipes() {
  const result = await request<{ recipes: Recipe[] }>("/recipes");
  return result.recipes;
}

export function createRecipe(recipe: RecipeInput) {
  return request<{ id: string }>("/recipes", {
    method: "POST",
    body: JSON.stringify(recipe),
  });
}

export function updateRecipe(id: string, recipe: RecipeInput) {
  return request<{ id: string }>(`/recipes/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(recipe),
  });
}

export function removeRecipe(id: string) {
  return request<void>(`/recipes/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function setDailyGoal(date: string, goal: number) {
  return request<{ date: string; goal: number }>("/tracker/goal", {
    method: "PUT",
    body: JSON.stringify({ date, goal }),
  });
}

export function addEntry(date: string, entry: FoodEntry) {
  return request<{ date: string; entry: FoodEntry }>("/tracker/entries", {
    method: "POST",
    body: JSON.stringify({ date, ...entry }),
  });
}

export function updateEntry(date: string, entry: FoodEntry) {
  return request<{ date: string; entry: FoodEntry }>(
    `/tracker/entries/${encodeURIComponent(entry.id)}`,
    {
      method: "PUT",
      body: JSON.stringify({ date, ...entry }),
    },
  );
}

export function removeEntry(id: string) {
  return request<void>(`/tracker/entries/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

export function importLocalTracker(state: TrackerState) {
  return request<{ imported: boolean }>("/tracker/import", {
    method: "POST",
    body: JSON.stringify({
      goal: state.goal,
      entriesByDate: state.entriesByDate,
    }),
  });
}

export function searchFoods(query: string, signal?: AbortSignal) {
  return getFoodCatalog({ q: query, page: 1, pageSize: 30 }, signal);
}

export function getFoodCatalog(
  options: { q?: string; category?: string; page?: number; pageSize?: number },
  signal?: AbortSignal,
) {
  const params = new URLSearchParams();
  if (options.q) params.set("q", options.q);
  if (options.category) params.set("category", options.category);
  if (options.page) params.set("page", String(options.page));
  if (options.pageSize) params.set("pageSize", String(options.pageSize));
  return request<FoodCatalogPage>(
    `/foods?${params.toString()}`,
    { signal },
  );
}
