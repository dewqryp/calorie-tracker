import { createDemoState } from "./sampleData";
import type { FoodEntry, MealId, TrackerState } from "./types";

export const STORAGE_KEY = "emko-tracker-v1";

const meals = new Set<MealId>(["breakfast", "lunch", "dinner", "snack"]);

function isFoodEntry(value: unknown): value is FoodEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;

  return (
    typeof entry.id === "string" &&
    typeof entry.name === "string" &&
    entry.name.trim().length > 0 &&
    typeof entry.portion === "number" &&
    Number.isFinite(entry.portion) &&
    entry.portion > 0 &&
    typeof entry.calories === "number" &&
    Number.isFinite(entry.calories) &&
    entry.calories >= 0 &&
    typeof entry.protein === "number" &&
    Number.isFinite(entry.protein) &&
    entry.protein >= 0 &&
    typeof entry.carbs === "number" &&
    Number.isFinite(entry.carbs) &&
    entry.carbs >= 0 &&
    typeof entry.fat === "number" &&
    Number.isFinite(entry.fat) &&
    entry.fat >= 0 &&
    typeof entry.meal === "string" &&
    meals.has(entry.meal as MealId)
  );
}

function isTrackerState(value: unknown): value is TrackerState {
  if (typeof value !== "object" || value === null) return false;
  const state = value as Record<string, unknown>;
  if (
    state.version !== 1 ||
    typeof state.goal !== "number" ||
    !Number.isFinite(state.goal) ||
    state.goal <= 0 ||
    typeof state.entriesByDate !== "object" ||
    state.entriesByDate === null ||
    (state.demoDate !== null && typeof state.demoDate !== "string")
  ) {
    return false;
  }

  return Object.values(state.entriesByDate).every(
    (entries) => Array.isArray(entries) && entries.every(isFoodEntry),
  );
}

export function loadTrackerState(
  storage: Pick<Storage, "getItem" | "setItem">,
  today: string,
): TrackerState {
  const saved = storage.getItem(STORAGE_KEY);
  if (saved !== null) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(saved);
    } catch {
      throw new Error("Сохранённый дневник повреждён.");
    }

    if (!isTrackerState(parsed)) {
      throw new Error("Формат сохранённого дневника не поддерживается.");
    }
    return parsed;
  }

  const initial = createDemoState(today);
  storage.setItem(STORAGE_KEY, JSON.stringify(initial));
  return initial;
}

export function saveTrackerState(
  storage: Pick<Storage, "setItem">,
  state: TrackerState,
): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
}
