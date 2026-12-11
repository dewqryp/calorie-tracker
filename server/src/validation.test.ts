import { describe, expect, it } from "vitest";
import {
  dateSchema,
  entryRequestSchema,
  foodCatalogQuerySchema,
  goalRequestSchema,
  registerSchema,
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
});
