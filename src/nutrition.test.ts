import { describe, expect, it } from "vitest";
import {
  calculateCalorieSuggestion,
  dateKey,
  DEFAULT_PROFILE,
  progressPercent,
  scaleNutrition,
  shiftDate,
  sumNutrition,
} from "./nutrition";
import type { FoodEntry, NutritionFood } from "./types";

const entries: FoodEntry[] = [
  {
    id: "one",
    name: "Овсянка",
    portion: 200,
    calories: 250,
    protein: 8,
    carbs: 42,
    fat: 5,
    meal: "breakfast",
  },
  {
    id: "two",
    name: "Яблоко",
    portion: 150,
    calories: 80,
    protein: 0.5,
    carbs: 21,
    fat: 0.2,
    meal: "snack",
  },
];

describe("nutrition calculations", () => {
  it("adds calories and macros across entries", () => {
    expect(sumNutrition(entries)).toEqual({
      calories: 330,
      protein: 8.5,
      carbs: 63,
      fat: 5.2,
    });
  });

  it("returns zero totals for an empty day", () => {
    expect(sumNutrition([])).toEqual({
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
    });
  });

  it("clamps progress to the goal and handles an invalid goal", () => {
    expect(progressPercent(120, 100)).toBe(100);
    expect(progressPercent(-4, 100)).toBe(0);
    expect(progressPercent(20, 0)).toBe(0);
  });

  it("shifts calendar dates across month boundaries without UTC drift", () => {
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(dateKey(new Date(2026, 0, 2))).toBe("2026-01-02");
  });

  it("scales all nutrition values from the 100 g basis", () => {
    const food: NutritionFood = {
      id: "oats",
      name: "Овсянка",
      category: "Крупы",
      source: "custom",
      portion: 100,
      calories: 389,
      protein: 16.9,
      carbs: 66.3,
      fat: 6.9,
    };
    expect(scaleNutrition(food, 50)).toEqual({
      calories: 194.5,
      protein: 8.5,
      carbs: 33.2,
      fat: 3.5,
    });
    expect(scaleNutrition(food, 0)).toEqual({
      calories: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
    });
  });

  it("estimates daily calories only with complete profile data", () => {
    expect(calculateCalorieSuggestion(DEFAULT_PROFILE)).toBeNull();
    const profile = {
      ...DEFAULT_PROFILE,
      age: 30,
      currentWeightKg: 72.5,
      heightCm: 178,
      sex: "male" as const,
      weightGoal: "lose" as const,
    };
    expect(calculateCalorieSuggestion(profile)).toBe(2300);
    expect(
      calculateCalorieSuggestion({ ...profile, sex: "unspecified" }),
    ).toBeNull();
  });
});
