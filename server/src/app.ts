import cookieParser from "cookie-parser";
import { randomUUID } from "node:crypto";
import path from "node:path";
import express, {
  type ErrorRequestHandler,
  type NextFunction,
  type Request,
  type RequestHandler,
  type Response,
} from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import type { Pool, PoolClient, QueryResultRow } from "pg";
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  hashSessionToken,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  setSessionCookie,
  verifyPassword,
} from "./auth.js";
import { config } from "./config.js";
import type { AuthUser } from "./express.js";
import {
  dateSchema,
  entryRequestSchema,
  foodEntrySchema,
  foodCatalogQuerySchema,
  favoriteRequestSchema,
  goalRequestSchema,
  historyQuerySchema,
  importRequestSchema,
  loginSchema,
  profileRequestSchema,
  recipeRequestSchema,
  registerSchema,
  userFoodRequestSchema,
  uuidSchema,
  weightMeasurementSchema,
} from "./validation.js";

type EntryRow = QueryResultRow & {
  id: string;
  name: string;
  portion: string | number;
  calories: string | number;
  protein: string | number;
  carbs: string | number;
  fat: string | number;
  meal: "breakfast" | "lunch" | "dinner" | "snack";
};

type FoodRow = QueryResultRow & {
  id: string;
  name: string;
  category: string;
  source: string;
  serving_grams: string | number;
  calories: string | number;
  protein: string | number;
  carbs: string | number;
  fat: string | number;
};

type ProfileRow = QueryResultRow & {
  display_name: string;
  age: number | null;
  height_cm: string | number | null;
  current_weight_kg: string | number | null;
  sex: "female" | "male" | "unspecified";
  activity_level: "sedentary" | "light" | "moderate" | "high" | "very_high";
  weight_goal: "maintain" | "lose" | "gain";
  calorie_goal: number;
  protein_goal: string | number;
  carbs_goal: string | number;
  fat_goal: string | number;
};

type WeightRow = QueryResultRow & {
  id: string;
  measurement_date: string;
  weight_kg: string | number;
};

type RecipeIngredientRow = QueryResultRow & {
  recipe_id: string;
  recipe_name: string;
  servings: string | number;
  ingredient_id: string;
  food_id: string;
  food_name: string;
  source: string;
  category: string;
  portion_grams: string | number;
  calories: string | number;
  protein: string | number;
  carbs: string | number;
  fat: string | number;
};

function getUser(request: Request): AuthUser {
  if (!request.authUser) {
    throw new Error("Authenticated route is missing its user context.");
  }
  return request.authUser;
}

function toEntry(row: EntryRow) {
  return {
    id: row.id,
    name: row.name,
    portion: Number(row.portion),
    calories: Number(row.calories),
    protein: Number(row.protein),
    carbs: Number(row.carbs),
    fat: Number(row.fat),
    meal: row.meal,
  };
}

function toFood(row: FoodRow) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    source: row.source,
    portion: Number(row.serving_grams),
    calories: Number(row.calories),
    protein: Number(row.protein),
    carbs: Number(row.carbs),
    fat: Number(row.fat),
  };
}

function toProfile(row: ProfileRow) {
  return {
    displayName: row.display_name,
    age: row.age,
    heightCm: row.height_cm === null ? null : Number(row.height_cm),
    currentWeightKg:
      row.current_weight_kg === null ? null : Number(row.current_weight_kg),
    sex: row.sex,
    activityLevel: row.activity_level,
    weightGoal: row.weight_goal,
    calorieGoal: Number(row.calorie_goal),
    proteinGoal: Number(row.protein_goal),
    carbsGoal: Number(row.carbs_goal),
    fatGoal: Number(row.fat_goal),
  };
}

function toWeight(row: WeightRow) {
  return {
    id: row.id,
    date: row.measurement_date,
    weightKg: Number(row.weight_kg),
  };
}

function toRecipe(ingredients: RecipeIngredientRow[]) {
  const first = ingredients[0];
  if (!first) return null;
  const servings = Number(first.servings);
  const portionFactor = 1 / (100 * servings);
  const totals = ingredients.reduce(
    (sum, ingredient) => {
      const factor = Number(ingredient.portion_grams) * portionFactor;
      return {
        calories: sum.calories + Number(ingredient.calories) * factor,
        protein: sum.protein + Number(ingredient.protein) * factor,
        carbs: sum.carbs + Number(ingredient.carbs) * factor,
        fat: sum.fat + Number(ingredient.fat) * factor,
        portion: sum.portion + Number(ingredient.portion_grams) / servings,
      };
    },
    { calories: 0, protein: 0, carbs: 0, fat: 0, portion: 0 },
  );
  return {
    id: first.recipe_id,
    name: first.recipe_name,
    servings,
    portion: Math.round(totals.portion * 10) / 10,
    calories: Math.round(totals.calories * 10) / 10,
    protein: Math.round(totals.protein * 10) / 10,
    carbs: Math.round(totals.carbs * 10) / 10,
    fat: Math.round(totals.fat * 10) / 10,
    ingredients: ingredients.map((ingredient) => ({
      id: ingredient.ingredient_id,
      foodId: ingredient.food_id,
      name: ingredient.food_name,
      source: ingredient.source,
      category: ingredient.category,
      portionGrams: Number(ingredient.portion_grams),
      calories: Number(ingredient.calories),
      protein: Number(ingredient.protein),
      carbs: Number(ingredient.carbs),
      fat: Number(ingredient.fat),
    })),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
  );
}

function isForeignKeyViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error.code === "23503" || error.code === "23001")
  );
}

function validateOrigin(
  request: Request,
  response: Response,
  next: NextFunction,
): void {
  const origin = request.get("origin");
  if (origin) {
    try {
      if (new URL(origin).host !== request.get("host")) {
        response.status(403).json({ error: "Запрос отклонён." });
        return;
      }
    } catch {
      response.status(403).json({ error: "Запрос отклонён." });
      return;
    }
  }
  next();
}

function requireAuth(database: Pool): RequestHandler {
  return async (request, response, next) => {
    const token = request.cookies?.[SESSION_COOKIE];
    if (typeof token !== "string" || token.length < 32) {
      response.status(401).json({ error: "Войди в аккаунт, чтобы продолжить." });
      return;
    }

    try {
      const result = await database.query<{
        id: string;
        email: string;
      }>(
        `SELECT users.id, users.email
           FROM user_sessions
           JOIN users ON users.id = user_sessions.user_id
          WHERE user_sessions.token_hash = $1
            AND user_sessions.expires_at > NOW()`,
        [hashSessionToken(token)],
      );

      const user = result.rows[0];
      if (!user) {
        clearSessionCookie(response);
        response.status(401).json({ error: "Сессия истекла. Войди снова." });
        return;
      }

      request.authUser = user;
      next();
    } catch (error) {
      next(error);
    }
  };
}

async function inTransaction<T>(
  database: Pool,
  operation: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await database.connect();
  let started = false;

  try {
    await client.query("BEGIN");
    started = true;
    const result = await operation(client);
    await client.query("COMMIT");
    started = false;
    return result;
  } catch (error) {
    if (started) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Database transaction rollback failed.", rollbackError);
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

export function createApp(database: Pool) {
  const app = express();
  const authenticated = requireAuth(database);
  const authRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
  });

  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "1mb" }));
  app.use(cookieParser());

  app.get("/api/health", async (_request, response) => {
    try {
      await database.query("SELECT 1");
      response.json({ status: "ok", database: "connected" });
    } catch (error) {
      console.error("Database health check failed.", error);
      response.status(503).json({ status: "unavailable", database: "offline" });
    }
  });

  app.post(
    "/api/auth/register",
    validateOrigin,
    authRateLimit,
    async (request, response, next) => {
      const parsed = registerSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({
          error: "Проверь почту и пароль (не менее 10 символов).",
        });
        return;
      }

      const { email, password } = parsed.data;
      const passwordHash = await hashPassword(password);
      const userId = randomUUID();
      const token = createSessionToken();

      try {
        await inTransaction(database, async (client) => {
          await client.query(
            "INSERT INTO users (id, email, password_hash) VALUES ($1, $2, $3)",
            [userId, email, passwordHash],
          );
          await client.query(
            "INSERT INTO user_profiles (user_id) VALUES ($1)",
            [userId],
          );
          await client.query(
            `INSERT INTO user_sessions (token_hash, user_id, expires_at)
             VALUES ($1, $2, NOW() + INTERVAL '30 days')`,
            [hashSessionToken(token), userId],
          );
        });

        setSessionCookie(response, token);
        response.status(201).json({
          user: { id: userId, email },
          created: true,
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          response.status(409).json({ error: "Аккаунт с такой почтой уже есть." });
          return;
        }
        next(error);
      }
    },
  );

  app.post(
    "/api/auth/login",
    validateOrigin,
    authRateLimit,
    async (request, response, next) => {
      const parsed = loginSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Проверь почту и пароль." });
        return;
      }

      try {
        const result = await database.query<{
          id: string;
          email: string;
          password_hash: string;
        }>(
          "SELECT id, email, password_hash FROM users WHERE LOWER(email) = $1",
          [parsed.data.email],
        );
        const user = result.rows[0];
        if (!user || !(await verifyPassword(parsed.data.password, user.password_hash))) {
          response.status(401).json({ error: "Неверная почта или пароль." });
          return;
        }

        const token = createSessionToken();
        await database.query(
          `INSERT INTO user_sessions (token_hash, user_id, expires_at)
           VALUES ($1, $2, NOW() + INTERVAL '30 days')`,
          [hashSessionToken(token), user.id],
        );
        setSessionCookie(response, token);
        response.json({
          user: { id: user.id, email: user.email },
          created: false,
        });
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/auth/me", authenticated, (request, response) => {
    response.json({ user: getUser(request) });
  });

  app.post("/api/auth/logout", validateOrigin, async (request, response, next) => {
    try {
      const token = request.cookies?.[SESSION_COOKIE];
      if (typeof token === "string") {
        await database.query("DELETE FROM user_sessions WHERE token_hash = $1", [
          hashSessionToken(token),
        ]);
      }
      clearSessionCookie(response);
      response.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/profile", authenticated, async (request, response, next) => {
    try {
      const user = getUser(request);
      const result = await database.query<ProfileRow>(
        `SELECT display_name, age, height_cm, current_weight_kg, sex,
                activity_level, weight_goal, calorie_goal, protein_goal,
                carbs_goal, fat_goal
           FROM user_profiles
          WHERE user_id = $1`,
        [user.id],
      );
      if (!result.rows[0]) {
        response.status(404).json({ error: "Профиль не найден." });
        return;
      }
      response.json({ profile: toProfile(result.rows[0]) });
    } catch (error) {
      next(error);
    }
  });

  app.put(
    "/api/profile",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = profileRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Проверь данные профиля и цели." });
        return;
      }

      try {
        const user = getUser(request);
        const profile = parsed.data;
        const result = await inTransaction(database, async (client) => {
          const updatedProfile = await client.query<ProfileRow>(
            `INSERT INTO user_profiles
             (user_id, display_name, age, height_cm, current_weight_kg, sex,
              activity_level, weight_goal, calorie_goal, protein_goal, carbs_goal, fat_goal)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (user_id) DO UPDATE SET
             display_name = EXCLUDED.display_name,
             age = EXCLUDED.age,
             height_cm = EXCLUDED.height_cm,
             current_weight_kg = EXCLUDED.current_weight_kg,
             sex = EXCLUDED.sex,
             activity_level = EXCLUDED.activity_level,
             weight_goal = EXCLUDED.weight_goal,
             calorie_goal = EXCLUDED.calorie_goal,
             protein_goal = EXCLUDED.protein_goal,
             carbs_goal = EXCLUDED.carbs_goal,
             fat_goal = EXCLUDED.fat_goal,
             updated_at = NOW()
           RETURNING display_name, age, height_cm, current_weight_kg, sex,
                     activity_level, weight_goal, calorie_goal, protein_goal,
                     carbs_goal, fat_goal`,
            [
              user.id,
              profile.displayName,
              profile.age,
              profile.heightCm,
              profile.currentWeightKg,
              profile.sex,
              profile.activityLevel,
              profile.weightGoal,
              profile.calorieGoal,
              profile.proteinGoal,
              profile.carbsGoal,
              profile.fatGoal,
            ],
          );
          await client.query(
            "UPDATE users SET default_calorie_goal = $1 WHERE id = $2",
            [profile.calorieGoal, user.id],
          );
          return updatedProfile;
        });
        response.json({ profile: toProfile(result.rows[0]) });
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/weight", authenticated, async (request, response, next) => {
    try {
      const user = getUser(request);
      const result = await database.query<WeightRow>(
        `SELECT id, measurement_date::text, weight_kg
           FROM weight_measurements
          WHERE user_id = $1
          ORDER BY measurement_date DESC
          LIMIT 1000`,
        [user.id],
      );
      response.json({ measurements: result.rows.map(toWeight).reverse() });
    } catch (error) {
      next(error);
    }
  });

  app.put(
    "/api/weight",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = weightMeasurementSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Укажи дату и вес от 25 до 350 кг." });
        return;
      }

      try {
        const user = getUser(request);
        const result = await inTransaction(database, async (client) => {
          const measurement = await client.query<WeightRow>(
            `INSERT INTO weight_measurements (id, user_id, measurement_date, weight_kg)
           VALUES ($1, $2, $3::date, $4)
           ON CONFLICT (user_id, measurement_date)
           DO UPDATE SET weight_kg = EXCLUDED.weight_kg
           RETURNING id, measurement_date::text, weight_kg`,
            [randomUUID(), user.id, parsed.data.date, parsed.data.weightKg],
          );
          await client.query(
            `UPDATE user_profiles SET current_weight_kg = (
             SELECT weight_kg FROM weight_measurements
              WHERE user_id = $1
              ORDER BY measurement_date DESC LIMIT 1
           ), updated_at = NOW()
           WHERE user_id = $1`,
            [user.id],
          );
          return measurement;
        });
        response.json({ measurement: toWeight(result.rows[0]) });
      } catch (error) {
        next(error);
      }
    },
  );

  app.delete(
    "/api/weight/:date",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsedDate = dateSchema.safeParse(request.params.date);
      if (!parsedDate.success) {
        response.status(400).json({ error: "Укажи корректную дату измерения." });
        return;
      }

      try {
        const user = getUser(request);
        const deleted = await inTransaction(database, async (client) => {
          const result = await client.query(
            "DELETE FROM weight_measurements WHERE user_id = $1 AND measurement_date = $2::date",
            [user.id, parsedDate.data],
          );
          if (result.rowCount === 0) return false;
          await client.query(
            `UPDATE user_profiles SET current_weight_kg = (
               SELECT weight_kg FROM weight_measurements
                WHERE user_id = $1
                ORDER BY measurement_date DESC LIMIT 1
             ), updated_at = NOW()
             WHERE user_id = $1`,
            [user.id],
          );
          return true;
        });
        if (!deleted) {
          response.status(404).json({ error: "Измерение не найдено." });
          return;
        }
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/tracker/history", authenticated, async (request, response, next) => {
    const parsed = historyQuerySchema.safeParse({
      from: request.query.from,
      to: request.query.to,
    });
    if (!parsed.success) {
      response.status(400).json({ error: "Укажи период истории не длиннее года." });
      return;
    }

    try {
      const user = getUser(request);
      const result = await database.query<{
        date: string;
        goal: number;
        entry_count: number;
        calories: string | number;
        protein: string | number;
        carbs: string | number;
        fat: string | number;
      }>(
        `SELECT days.day::date::text AS date,
                COALESCE(goals.calorie_goal, users.default_calorie_goal) AS goal,
                COUNT(entries.id)::int AS entry_count,
                COALESCE(SUM(entries.calories), 0) AS calories,
                COALESCE(SUM(entries.protein), 0) AS protein,
                COALESCE(SUM(entries.carbs), 0) AS carbs,
                COALESCE(SUM(entries.fat), 0) AS fat
           FROM generate_series($2::date, $3::date, INTERVAL '1 day') AS days(day)
           CROSS JOIN users
           LEFT JOIN daily_goals AS goals
             ON goals.user_id = users.id AND goals.goal_date = days.day::date
           LEFT JOIN food_entries AS entries
             ON entries.user_id = users.id AND entries.entry_date = days.day::date
          WHERE users.id = $1
          GROUP BY days.day, goals.calorie_goal, users.default_calorie_goal
          ORDER BY days.day`,
        [user.id, parsed.data.from, parsed.data.to],
      );
      response.json({
        days: result.rows.map((row) => ({
          date: row.date,
          goal: Number(row.goal),
          entryCount: Number(row.entry_count),
          calories: Number(row.calories),
          protein: Number(row.protein),
          carbs: Number(row.carbs),
          fat: Number(row.fat),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/tracker", authenticated, async (request, response, next) => {
    const parsedDate = dateSchema.safeParse(request.query.date);
    if (!parsedDate.success) {
      response.status(400).json({ error: "Укажи корректную дату дневника." });
      return;
    }

    try {
      const user = getUser(request);
      const [goalResult, entriesResult] = await Promise.all([
        database.query<{ goal: number }>(
          `SELECT COALESCE(daily_goals.calorie_goal, users.default_calorie_goal) AS goal
             FROM users
             LEFT JOIN daily_goals
               ON daily_goals.user_id = users.id
              AND daily_goals.goal_date = $2::date
            WHERE users.id = $1`,
          [user.id, parsedDate.data],
        ),
        database.query<EntryRow>(
          `SELECT id, name, portion, calories, protein, carbs, fat, meal
             FROM food_entries
            WHERE user_id = $1 AND entry_date = $2::date
            ORDER BY created_at, id`,
          [user.id, parsedDate.data],
        ),
      ]);

      response.json({
        date: parsedDate.data,
        goal: Number(goalResult.rows[0]?.goal ?? 2000),
        entries: entriesResult.rows.map(toEntry),
      });
    } catch (error) {
      next(error);
    }
  });

  app.put(
    "/api/tracker/goal",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = goalRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Укажи цель от 1 до 10 000 ккал." });
        return;
      }

      try {
        const user = getUser(request);
        await inTransaction(database, async (client) => {
          await client.query(
            "UPDATE users SET default_calorie_goal = $1 WHERE id = $2",
            [parsed.data.goal, user.id],
          );
          await client.query(
            "UPDATE user_profiles SET calorie_goal = $1, updated_at = NOW() WHERE user_id = $2",
            [parsed.data.goal, user.id],
          );
          await client.query(
            `INSERT INTO daily_goals (user_id, goal_date, calorie_goal)
             VALUES ($1, $2::date, $3)
             ON CONFLICT (user_id, goal_date)
             DO UPDATE SET calorie_goal = EXCLUDED.calorie_goal, updated_at = NOW()`,
            [user.id, parsed.data.date, parsed.data.goal],
          );
        });
        response.json({ date: parsed.data.date, goal: parsed.data.goal });
      } catch (error) {
        next(error);
      }
    },
  );

  app.post(
    "/api/tracker/entries",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = entryRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Проверь данные продукта и порции." });
        return;
      }

      try {
        const user = getUser(request);
        const { date, ...entry } = parsed.data;
        const result = await database.query<EntryRow>(
          `INSERT INTO food_entries
             (id, user_id, entry_date, meal, name, portion, calories, protein, carbs, fat)
           VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10)
           RETURNING id, name, portion, calories, protein, carbs, fat, meal`,
          [
            randomUUID(),
            user.id,
            date,
            entry.meal,
            entry.name,
            entry.portion,
            entry.calories,
            entry.protein,
            entry.carbs,
            entry.fat,
          ],
        );
        response.status(201).json({ date, entry: toEntry(result.rows[0]) });
      } catch (error) {
        next(error);
      }
    },
  );

  app.put(
    "/api/tracker/entries/:id",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const id = request.params.id;
      const parsedId = uuidSchema.safeParse(id);
      const parsed = entryRequestSchema.safeParse(request.body);
      if (!parsedId.success) {
        response.status(400).json({ error: "Некорректный идентификатор записи." });
        return;
      }
      if (!parsed.success) {
        response.status(400).json({ error: "Проверь данные продукта и порции." });
        return;
      }
      try {
        const user = getUser(request);
        const { date, ...entry } = parsed.data;
        const result = await database.query<EntryRow>(
          `UPDATE food_entries
              SET name = $1, portion = $2, calories = $3, protein = $4,
                  carbs = $5, fat = $6, meal = $7, updated_at = NOW()
            WHERE id = $8::uuid AND user_id = $9 AND entry_date = $10::date
            RETURNING id, name, portion, calories, protein, carbs, fat, meal`,
          [
            entry.name,
            entry.portion,
            entry.calories,
            entry.protein,
            entry.carbs,
            entry.fat,
            entry.meal,
            id,
            user.id,
            date,
          ],
        );

        if (!result.rows[0]) {
          response.status(404).json({ error: "Запись не найдена." });
          return;
        }
        response.json({ date, entry: toEntry(result.rows[0]) });
      } catch (error) {
        next(error);
      }
    },
  );

  app.delete(
    "/api/tracker/entries/:id",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const id = request.params.id;
      if (!uuidSchema.safeParse(id).success) {
        response.status(400).json({ error: "Некорректный идентификатор записи." });
        return;
      }

      try {
        const user = getUser(request);
        const result = await database.query(
          "DELETE FROM food_entries WHERE id = $1::uuid AND user_id = $2",
          [id, user.id],
        );
        if (result.rowCount === 0) {
          response.status(404).json({ error: "Запись не найдена." });
          return;
        }
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );

  app.post(
    "/api/tracker/import",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = importRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Локальный дневник имеет неверный формат." });
        return;
      }

      try {
        const user = getUser(request);
        const imported = await inTransaction(database, async (client) => {
          await client.query("SELECT id FROM users WHERE id = $1 FOR UPDATE", [
            user.id,
          ]);
          const existing = await client.query<{ exists: boolean }>(
            `SELECT EXISTS (
               SELECT 1 FROM food_entries WHERE user_id = $1
               UNION ALL
               SELECT 1 FROM daily_goals WHERE user_id = $1
             ) AS exists`,
            [user.id],
          );
          if (existing.rows[0]?.exists) {
            return false;
          }

          await client.query(
            "UPDATE users SET default_calorie_goal = $1 WHERE id = $2",
            [parsed.data.goal, user.id],
          );
          await client.query(
            "UPDATE user_profiles SET calorie_goal = $1, updated_at = NOW() WHERE user_id = $2",
            [parsed.data.goal, user.id],
          );

          for (const [date, entries] of Object.entries(
            parsed.data.entriesByDate,
          )) {
            for (const entry of entries) {
              await client.query(
                `INSERT INTO food_entries
                   (id, user_id, entry_date, meal, name, portion, calories, protein, carbs, fat)
                 VALUES ($1, $2, $3::date, $4, $5, $6, $7, $8, $9, $10)`,
                [
                  randomUUID(),
                  user.id,
                  date,
                  entry.meal,
                  entry.name,
                  entry.portion,
                  entry.calories,
                  entry.protein,
                  entry.carbs,
                  entry.fat,
                ],
              );
            }
          }

          return true;
        });
        if (!imported) {
          response.status(409).json({
            error: "В аккаунте уже есть данные, импорт не выполнен.",
          });
          return;
        }
        response.status(201).json({ imported: true });
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/user-foods", authenticated, async (request, response, next) => {
    try {
      const user = getUser(request);
      const result = await database.query<FoodRow & { favorite: boolean }>(
        `SELECT foods.id, foods.name, foods.category, 'custom' AS source,
                100 AS serving_grams, foods.calories, foods.protein, foods.carbs, foods.fat,
                (favorites.user_food_id IS NOT NULL) AS favorite
           FROM user_foods AS foods
           LEFT JOIN favorite_foods AS favorites
             ON favorites.user_id = foods.user_id
            AND favorites.user_food_id = foods.id
          WHERE foods.user_id = $1
          ORDER BY foods.name, foods.id`,
        [user.id],
      );
      response.json({
        foods: result.rows.map((row) => ({
          ...toFood(row),
          favorite: row.favorite,
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    "/api/user-foods",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = userFoodRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Проверь продукт и значения на 100 г." });
        return;
      }

      try {
        const user = getUser(request);
        const food = parsed.data;
        const result = await database.query<FoodRow>(
          `INSERT INTO user_foods (id, user_id, name, category, calories, protein, carbs, fat)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, name, category, 'custom' AS source, 100 AS serving_grams,
                     calories, protein, carbs, fat`,
          [
            randomUUID(),
            user.id,
            food.name,
            food.category || "Мои продукты",
            food.calories,
            food.protein,
            food.carbs,
            food.fat,
          ],
        );
        response.status(201).json({ food: toFood(result.rows[0]) });
      } catch (error) {
        if (isUniqueViolation(error)) {
          response.status(409).json({ error: "Продукт с таким названием уже есть." });
          return;
        }
        next(error);
      }
    },
  );

  app.put(
    "/api/user-foods/:id",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const id = uuidSchema.safeParse(request.params.id);
      const parsed = userFoodRequestSchema.safeParse(request.body);
      if (!id.success || !parsed.success) {
        response.status(400).json({ error: "Проверь продукт и значения на 100 г." });
        return;
      }

      try {
        const user = getUser(request);
        const food = parsed.data;
        const result = await database.query<FoodRow>(
          `UPDATE user_foods
              SET name = $1, category = $2, calories = $3, protein = $4,
                  carbs = $5, fat = $6, updated_at = NOW()
            WHERE id = $7 AND user_id = $8
            RETURNING id, name, category, 'custom' AS source, 100 AS serving_grams,
                      calories, protein, carbs, fat`,
          [
            food.name,
            food.category || "Мои продукты",
            food.calories,
            food.protein,
            food.carbs,
            food.fat,
            id.data,
            user.id,
          ],
        );
        if (!result.rows[0]) {
          response.status(404).json({ error: "Пользовательский продукт не найден." });
          return;
        }
        response.json({ food: toFood(result.rows[0]) });
      } catch (error) {
        if (isUniqueViolation(error)) {
          response.status(409).json({ error: "Продукт с таким названием уже есть." });
          return;
        }
        next(error);
      }
    },
  );

  app.delete(
    "/api/user-foods/:id",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const id = uuidSchema.safeParse(request.params.id);
      if (!id.success) {
        response.status(400).json({ error: "Некорректный идентификатор продукта." });
        return;
      }

      try {
        const user = getUser(request);
        const result = await database.query(
          "DELETE FROM user_foods WHERE id = $1 AND user_id = $2",
          [id.data, user.id],
        );
        if (result.rowCount === 0) {
          response.status(404).json({ error: "Пользовательский продукт не найден." });
          return;
        }
        response.status(204).end();
      } catch (error) {
        if (isForeignKeyViolation(error)) {
          response.status(409).json({
            error: "Сначала удали продукт из сохранённых рецептов.",
          });
          return;
        }
        next(error);
      }
    },
  );

  app.get("/api/favorites", authenticated, async (request, response, next) => {
    try {
      const user = getUser(request);
      const result = await database.query<FoodRow>(
        `SELECT foods.id, foods.name, foods.category, foods.source,
                foods.serving_grams, foods.calories, foods.protein, foods.carbs, foods.fat
           FROM (
             SELECT catalog.id, catalog.name, catalog.category, catalog.source,
                    catalog.serving_grams, catalog.calories, catalog.protein,
                    catalog.carbs, catalog.fat, favorites.user_id
               FROM favorite_foods AS favorites
               JOIN food_catalog AS catalog ON catalog.id = favorites.food_catalog_id
             UNION ALL
             SELECT personal.id, personal.name, personal.category, 'custom' AS source,
                    100 AS serving_grams, personal.calories, personal.protein,
                    personal.carbs, personal.fat, favorites.user_id
               FROM favorite_foods AS favorites
               JOIN user_foods AS personal ON personal.id = favorites.user_food_id
           ) AS foods
          WHERE foods.user_id = $1
          ORDER BY foods.name, foods.id`,
        [user.id],
      );
      response.json({ foods: result.rows.map(toFood) });
    } catch (error) {
      next(error);
    }
  });

  app.put(
    "/api/favorites",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = favoriteRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Проверь продукт в избранном." });
        return;
      }

      try {
        const user = getUser(request);
        const { foodId, source, favorite } = parsed.data;
        if (source === "custom") {
          const ownedFood = await database.query(
            "SELECT id FROM user_foods WHERE id = $1 AND user_id = $2",
            [foodId, user.id],
          );
          if (!ownedFood.rows[0]) {
            response.status(404).json({ error: "Пользовательский продукт не найден." });
            return;
          }
          if (favorite) {
            await database.query(
              `INSERT INTO favorite_foods (user_id, user_food_id)
               VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [user.id, foodId],
            );
          } else {
            await database.query(
              "DELETE FROM favorite_foods WHERE user_id = $1 AND user_food_id = $2",
              [user.id, foodId],
            );
          }
        } else {
          const catalogFood = await database.query(
            "SELECT id FROM food_catalog WHERE id = $1",
            [foodId],
          );
          if (!catalogFood.rows[0]) {
            response.status(404).json({ error: "Продукт каталога не найден." });
            return;
          }
          if (favorite) {
            await database.query(
              `INSERT INTO favorite_foods (user_id, food_catalog_id)
               VALUES ($1, $2) ON CONFLICT DO NOTHING`,
              [user.id, foodId],
            );
          } else {
            await database.query(
              "DELETE FROM favorite_foods WHERE user_id = $1 AND food_catalog_id = $2",
              [user.id, foodId],
            );
          }
        }
        response.json({ foodId, source, favorite });
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/recipes", authenticated, async (request, response, next) => {
    try {
      const user = getUser(request);
      const result = await database.query<RecipeIngredientRow>(
        `SELECT recipes.id AS recipe_id, recipes.name AS recipe_name, recipes.servings,
                ingredients.id AS ingredient_id,
                COALESCE(catalog.id, personal.id)::text AS food_id,
                COALESCE(catalog.name, personal.name) AS food_name,
                COALESCE(catalog.source, 'custom') AS source,
                COALESCE(catalog.category, personal.category) AS category,
                ingredients.portion_grams,
                COALESCE(catalog.calories, personal.calories) AS calories,
                COALESCE(catalog.protein, personal.protein) AS protein,
                COALESCE(catalog.carbs, personal.carbs) AS carbs,
                COALESCE(catalog.fat, personal.fat) AS fat
           FROM recipes
           JOIN recipe_ingredients AS ingredients ON ingredients.recipe_id = recipes.id
           LEFT JOIN food_catalog AS catalog ON catalog.id = ingredients.food_catalog_id
           LEFT JOIN user_foods AS personal ON personal.id = ingredients.user_food_id
          WHERE recipes.user_id = $1
          ORDER BY recipes.name, recipes.id, ingredients.id`,
        [user.id],
      );
      const grouped = new Map<string, RecipeIngredientRow[]>();
      for (const ingredient of result.rows) {
        const group = grouped.get(ingredient.recipe_id) ?? [];
        group.push(ingredient);
        grouped.set(ingredient.recipe_id, group);
      }
      response.json({
        recipes: [...grouped.values()].flatMap((ingredients) => {
          const recipe = toRecipe(ingredients);
          return recipe ? [recipe] : [];
        }),
      });
    } catch (error) {
      next(error);
    }
  });

  app.post(
    "/api/recipes",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const parsed = recipeRequestSchema.safeParse(request.body);
      if (!parsed.success) {
        response.status(400).json({ error: "Добавь ингредиенты и проверь рецепт." });
        return;
      }

      try {
        const user = getUser(request);
        const recipe = parsed.data;
        const id = randomUUID();
        await inTransaction(database, async (client) => {
          await client.query(
            "INSERT INTO recipes (id, user_id, name, servings) VALUES ($1, $2, $3, $4)",
            [id, user.id, recipe.name, recipe.servings],
          );
          for (const ingredient of recipe.ingredients) {
            if (ingredient.catalogFoodId) {
              const exists = await client.query(
                "SELECT id FROM food_catalog WHERE id = $1",
                [ingredient.catalogFoodId],
              );
              if (!exists.rows[0]) throw new Error("Ингредиент каталога не найден.");
            } else if (ingredient.userFoodId) {
              const exists = await client.query(
                "SELECT id FROM user_foods WHERE id = $1 AND user_id = $2",
                [ingredient.userFoodId, user.id],
              );
              if (!exists.rows[0]) throw new Error("Ингредиент из личного списка не найден.");
            }
            await client.query(
              `INSERT INTO recipe_ingredients
                 (id, recipe_id, food_catalog_id, user_food_id, portion_grams)
               VALUES ($1, $2, $3, $4, $5)`,
              [
                randomUUID(),
                id,
                ingredient.catalogFoodId ?? null,
                ingredient.userFoodId ?? null,
                ingredient.portionGrams,
              ],
            );
          }
        });
        response.status(201).json({ id });
      } catch (error) {
        if (error instanceof Error && error.message.startsWith("Ингредиент")) {
          response.status(400).json({ error: error.message });
          return;
        }
        next(error);
      }
    },
  );

  app.put(
    "/api/recipes/:id",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const id = uuidSchema.safeParse(request.params.id);
      const parsed = recipeRequestSchema.safeParse(request.body);
      if (!id.success || !parsed.success) {
        response.status(400).json({ error: "Проверь рецепт и его ингредиенты." });
        return;
      }

      try {
        const user = getUser(request);
        const recipe = parsed.data;
        await inTransaction(database, async (client) => {
          const updated = await client.query(
            `UPDATE recipes SET name = $1, servings = $2, updated_at = NOW()
              WHERE id = $3 AND user_id = $4`,
            [recipe.name, recipe.servings, id.data, user.id],
          );
          if (updated.rowCount === 0) throw new Error("Рецепт не найден.");
          await client.query("DELETE FROM recipe_ingredients WHERE recipe_id = $1", [
            id.data,
          ]);
          for (const ingredient of recipe.ingredients) {
            if (ingredient.catalogFoodId) {
              const exists = await client.query(
                "SELECT id FROM food_catalog WHERE id = $1",
                [ingredient.catalogFoodId],
              );
              if (!exists.rows[0]) throw new Error("Ингредиент каталога не найден.");
            } else if (ingredient.userFoodId) {
              const exists = await client.query(
                "SELECT id FROM user_foods WHERE id = $1 AND user_id = $2",
                [ingredient.userFoodId, user.id],
              );
              if (!exists.rows[0]) throw new Error("Ингредиент из личного списка не найден.");
            }
            await client.query(
              `INSERT INTO recipe_ingredients
                 (id, recipe_id, food_catalog_id, user_food_id, portion_grams)
               VALUES ($1, $2, $3, $4, $5)`,
              [
                randomUUID(),
                id.data,
                ingredient.catalogFoodId ?? null,
                ingredient.userFoodId ?? null,
                ingredient.portionGrams,
              ],
            );
          }
        });
        response.json({ id: id.data });
      } catch (error) {
        if (error instanceof Error) {
          if (error.message.startsWith("Ингредиент")) {
            response.status(400).json({ error: error.message });
            return;
          }
          if (error.message === "Рецепт не найден.") {
            response.status(404).json({ error: error.message });
            return;
          }
        }
        next(error);
      }
    },
  );

  app.delete(
    "/api/recipes/:id",
    authenticated,
    validateOrigin,
    async (request, response, next) => {
      const id = uuidSchema.safeParse(request.params.id);
      if (!id.success) {
        response.status(400).json({ error: "Некорректный идентификатор рецепта." });
        return;
      }

      try {
        const user = getUser(request);
        const result = await database.query(
          "DELETE FROM recipes WHERE id = $1 AND user_id = $2",
          [id.data, user.id],
        );
        if (result.rowCount === 0) {
          response.status(404).json({ error: "Рецепт не найден." });
          return;
        }
        response.status(204).end();
      } catch (error) {
        next(error);
      }
    },
  );

  app.get("/api/foods", async (request, response, next) => {
    const parsed = foodCatalogQuerySchema.safeParse({
      q: request.query.q ?? "",
      category: request.query.category ?? "",
      page: request.query.page ?? 1,
      pageSize: request.query.pageSize ?? 30,
    });
    if (!parsed.success) {
      response.status(400).json({ error: "Проверь параметры поиска каталога." });
      return;
    }

    try {
      const { q, category, page, pageSize } = parsed.data;
      const filterValues = [q, category];
      const [foodsResult, totalResult, categoriesResult] = await Promise.all([
        database.query<FoodRow>(
          `SELECT id, name, category, source, serving_grams, calories, protein, carbs, fat
           FROM food_catalog
          WHERE ($1::text = '' OR POSITION(LOWER($1) IN LOWER(name)) > 0)
            AND ($2::text = '' OR category = $2)
          ORDER BY name, id
          LIMIT $3 OFFSET $4`,
          [...filterValues, pageSize, (page - 1) * pageSize],
        ),
        database.query<{ total: string }>(
          `SELECT COUNT(*) AS total
             FROM food_catalog
            WHERE ($1::text = '' OR POSITION(LOWER($1) IN LOWER(name)) > 0)
              AND ($2::text = '' OR category = $2)`,
          filterValues,
        ),
        database.query<{ category: string }>(
          "SELECT DISTINCT category FROM food_catalog ORDER BY category",
        ),
      ]);
      const total = Number(totalResult.rows[0]?.total ?? 0);
      response.json({
        foods: foodsResult.rows.map(toFood),
        categories: categoriesResult.rows.map((row) => row.category),
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize),
      });
    } catch (error) {
      next(error);
    }
  });

  if (config.NODE_ENV === "production") {
    const distributionDirectory = path.resolve(process.cwd(), "dist");
    app.use(express.static(distributionDirectory, { index: false }));
    app.get(/^(?!\/api).*/, (_request, response) => {
      response.sendFile(path.join(distributionDirectory, "index.html"));
    });
  }

  app.use((_request, response) => {
    response.status(404).json({ error: "Маршрут не найден." });
  });

  const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
    console.error("Unhandled API request error.", error);
    response.status(500).json({ error: "Не удалось выполнить запрос." });
  };
  app.use(errorHandler);

  return app;
}
