import { describe, expect, it } from "vitest";
import { dateKey, progressPercent, shiftDate, sumNutrition } from "./nutrition";
import type { FoodEntry } from "./types";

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
});
