import { describe, expect, it } from "vitest";
import {
  dateSchema,
  entryRequestSchema,
  foodCatalogQuerySchema,
  profileRequestSchema,
  goalRequestSchema,
  historyQuerySchema,
  recipeRequestSchema,
  registerSchema,
  userFoodRequestSchema,
  weightMeasurementSchema,
} from "./validation.js";

describe("API validation", () => {
  it("normalizes email addresses and requires a long password", () => {
    expect(
      registerSchema.parse({
        email: "  PERSON@EXAMPLE.COM ",
        password: "a-very-safe-password",
      }).email,
    ).toBe("person@example.com");
    expect(
      registerSchema.safeParse({
        email: "person@example.com",
        password: "short",
      }).success,
    ).toBe(false);
  });

  it("rejects impossible dates and out-of-range goals", () => {
    expect(dateSchema.safeParse("2026-02-29").success).toBe(false);
    expect(dateSchema.safeParse("2028-02-29").success).toBe(true);
    expect(goalRequestSchema.safeParse({ date: "2026-12-11", goal: 0 }).success).toBe(
      false,
    );
  });

  it("validates entries before they reach the database", () => {
    expect(
      entryRequestSchema.safeParse({
        date: "2026-12-11",
        name: "Овсянка",
        portion: 100,
        calories: 389,
        protein: 16.9,
        carbs: 66.3,
        fat: 6.9,
        meal: "breakfast",
      }).success,
    ).toBe(true);
    expect(
      entryRequestSchema.safeParse({
        date: "2026-12-11",
        name: " ",
        portion: -1,
        calories: 100,
        protein: 1,
        carbs: 1,
        fat: 1,
        meal: "dessert",
      }).success,
    ).toBe(false);
  });

  it("bounds catalog pagination and normalizes its filters", () => {
    expect(
      foodCatalogQuerySchema.parse({
        q: "  Apple ",
        category: " Fruits ",
        page: "2",
        pageSize: "40",
      }),
    ).toEqual({ q: "Apple", category: "Fruits", page: 2, pageSize: 40 });
    expect(
      foodCatalogQuerySchema.safeParse({ page: "0", pageSize: "500" }).success,
    ).toBe(false);
  });

  it("validates optional profile details and nutrition targets", () => {
    const profile = {
      displayName: "Алекс",
      age: null,
      heightCm: null,
      currentWeightKg: null,
      sex: "unspecified",
      activityLevel: "moderate",
      weightGoal: "maintain",
      calorieGoal: 2000,
      proteinGoal: 110,
      carbsGoal: 220,
      fatGoal: 70,
    };
    expect(profileRequestSchema.safeParse(profile).success).toBe(true);
    expect(
      profileRequestSchema.safeParse({ ...profile, proteinGoal: -1 }).success,
    ).toBe(false);
  });

  it("limits nutrition history to valid date ranges", () => {
    expect(
      historyQuerySchema.safeParse({ from: "2026-12-01", to: "2026-12-31" })
        .success,
    ).toBe(true);
    expect(
      historyQuerySchema.safeParse({ from: "2026-12-31", to: "2026-12-01" })
        .success,
    ).toBe(false);
    expect(
      historyQuerySchema.safeParse({ from: "2025-01-01", to: "2026-12-31" })
        .success,
    ).toBe(false);
  });

  it("validates personal foods, weight entries, and recipes with one food source", () => {
    expect(
      userFoodRequestSchema.safeParse({
        name: "Овсянка",
        calories: 389,
        protein: 16.9,
        carbs: 66.3,
        fat: 6.9,
      }).success,
    ).toBe(true);
    expect(
      weightMeasurementSchema.safeParse({
        date: "2026-12-12",
        weightKg: 72.5,
      }).success,
    ).toBe(true);
    expect(
      recipeRequestSchema.safeParse({
        name: "Каша",
        servings: 2,
        ingredients: [
          {
            catalogFoodId: "3e3a8b8b-5616-4bdb-b7a3-429b07db2f75",
            portionGrams: 80,
          },
        ],
      }).success,
    ).toBe(true);
    expect(
      recipeRequestSchema.safeParse({
        name: "Неверный рецепт",
        servings: 1,
        ingredients: [
          {
            catalogFoodId: "3e3a8b8b-5616-4bdb-b7a3-429b07db2f75",
            userFoodId: "d17b52d0-849c-4ec5-8805-0742d4922d53",
            portionGrams: 80,
          },
        ],
      }).success,
    ).toBe(false);
  });
});
