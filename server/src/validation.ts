import { z } from "zod";

export const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }, "Invalid calendar date");

export const uuidSchema = z.string().uuid();

export const foodCatalogQuerySchema = z.object({
  q: z.string().trim().max(80).default(""),
  category: z.string().trim().max(100).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  pageSize: z.coerce.number().int().min(1).max(60).default(30),
});

export const registerSchema = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(10).max(128),
});

export const loginSchema = z.object({
  email: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  password: z.string().min(1).max(128),
});

export const foodEntrySchema = z.object({
  name: z.string().trim().min(1).max(100),
  portion: z.number().finite().positive().max(10000),
  calories: z.number().finite().nonnegative().max(10000),
  protein: z.number().finite().nonnegative().max(1000),
  carbs: z.number().finite().nonnegative().max(1000),
  fat: z.number().finite().nonnegative().max(1000),
  meal: z.enum(["breakfast", "lunch", "dinner", "snack"]),
});

export const entryRequestSchema = foodEntrySchema.extend({
  date: dateSchema,
});

export const goalRequestSchema = z.object({
  date: dateSchema,
  goal: z.number().int().min(1).max(10000),
});

export const profileRequestSchema = z.object({
  displayName: z.string().trim().max(80),
  age: z.number().int().min(13).max(120).nullable(),
  heightCm: z.number().finite().min(80).max(250).nullable(),
  currentWeightKg: z.number().finite().min(25).max(350).nullable(),
  sex: z.enum(["female", "male", "unspecified"]),
  activityLevel: z.enum(["sedentary", "light", "moderate", "high", "very_high"]),
  weightGoal: z.enum(["maintain", "lose", "gain"]),
  calorieGoal: z.number().int().min(1).max(10000),
  proteinGoal: z.number().finite().min(0).max(1000),
  carbsGoal: z.number().finite().min(0).max(1000),
  fatGoal: z.number().finite().min(0).max(1000),
});

export const weightMeasurementSchema = z.object({
  date: dateSchema,
  weightKg: z.number().finite().min(25).max(350),
});

export const historyQuerySchema = z
  .object({
    from: dateSchema,
    to: dateSchema,
  })
  .refine(
    ({ from, to }) =>
      (new Date(`${to}T00:00:00Z`).getTime() -
        new Date(`${from}T00:00:00Z`).getTime()) /
        86_400_000 <=
      366,
    "History range must not exceed 366 days",
  )
  .refine(({ from, to }) => from <= to, "History start must not follow its end");

export const userFoodRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  category: z.string().trim().max(100).default("Мои продукты"),
  calories: z.number().finite().min(0).max(10000),
  protein: z.number().finite().min(0).max(1000).default(0),
  carbs: z.number().finite().min(0).max(1000).default(0),
  fat: z.number().finite().min(0).max(1000).default(0),
});

export const favoriteRequestSchema = z.object({
  foodId: uuidSchema,
  source: z.enum(["catalog", "custom"]),
  favorite: z.boolean(),
});

const recipeIngredientSchema = z
  .object({
    catalogFoodId: uuidSchema.optional(),
    userFoodId: uuidSchema.optional(),
    portionGrams: z.number().finite().min(0.1).max(10000),
  })
  .refine(
    (ingredient) => Boolean(ingredient.catalogFoodId) !== Boolean(ingredient.userFoodId),
    "Choose exactly one food source",
  );

export const recipeRequestSchema = z.object({
  name: z.string().trim().min(1).max(100),
  servings: z.number().finite().min(0.1).max(100),
  ingredients: z.array(recipeIngredientSchema).min(1).max(50),
});

export const importRequestSchema = z
  .object({
    goal: z.number().int().min(1).max(10000),
    entriesByDate: z.record(dateSchema, z.array(foodEntrySchema).max(100)),
  })
  .superRefine((value, context) => {
    const total = Object.values(value.entriesByDate).reduce(
      (count, entries) => count + entries.length,
      0,
    );
    if (total > 2000) {
      context.addIssue({
        code: "custom",
        message: "Too many entries to import",
        path: ["entriesByDate"],
      });
    }
  });
