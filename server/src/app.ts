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
  goalRequestSchema,
  importRequestSchema,
  loginSchema,
  registerSchema,
  uuidSchema,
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

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "23505"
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
