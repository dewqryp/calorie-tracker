import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { runMigrations } from "./migrations.js";

const schema = `test_${randomUUID().replace(/-/g, "")}`;
const databaseUrl = process.env.DATABASE_URL_TEST;
let adminPool: Pool;
let database: Pool;
let app: ReturnType<typeof createApp>;

beforeAll(async () => {
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL_TEST is required. Start PostgreSQL and configure the test database.",
    );
  }

  adminPool = new Pool({ connectionString: databaseUrl });
  await adminPool.query(`CREATE SCHEMA "${schema}"`);
  database = new Pool({
    connectionString: databaseUrl,
    options: `-c search_path=${schema}`,
  });
  await runMigrations(database);
  await database.query(
    `INSERT INTO food_catalog
       (id, name, category, serving_grams, calories, protein, carbs, fat)
     VALUES ($1, 'Груша', 'Фрукты', 100, 57, 0.4, 15, 0.1)`,
    [randomUUID()],
  );
  app = createApp(database);
}, 30_000);

afterAll(async () => {
  if (database) await database.end();
  if (adminPool) {
    await adminPool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await adminPool.end();
  }
});

describe("authenticated tracker API", () => {
  it("allows paginated catalog browsing without an account", async () => {
    const guest = request(app);
    const page = await guest
      .get("/api/foods?q=Гру&category=Фрукты&page=1&pageSize=1")
      .expect(200);

    expect(page.body).toMatchObject({
      total: 1,
      page: 1,
      pageSize: 1,
      totalPages: 1,
      categories: ["Фрукты"],
    });
    expect(page.body.foods[0]).toMatchObject({
      name: "Груша",
      source: "curated",
    });
    expect(
      (await guest.get("/api/foods?pageSize=500")).status,
    ).toBe(400);
  });

  it("isolates accounts, persists entries, goals, and one-time imports", async () => {
    const alice = request.agent(app);
    const registration = await alice
      .post("/api/auth/register")
      .send({ email: "ALICE@example.com", password: "safe-password-123" });

    expect(registration.status).toBe(201);
    expect(registration.body.user.email).toBe("alice@example.com");
    expect(registration.headers["set-cookie"][0]).toMatch(/httponly/i);

    const date = "2026-12-11";
    const entry = {
      date,
      name: "Овсянка",
      portion: 120,
      calories: 467,
      protein: 20.3,
      carbs: 79.6,
      fat: 8.3,
      meal: "breakfast",
    };

    const createdEntry = await alice.post("/api/tracker/entries").send(entry);
    expect(createdEntry.status).toBe(201);
    const entryId = createdEntry.body.entry.id as string;
    expect(
      (
        await alice
          .put("/api/tracker/goal")
          .send({ date, goal: 1900 })
      ).body.goal,
    ).toBe(1900);

    const aliceDay = await alice.get(`/api/tracker?date=${date}`);
    expect(aliceDay.status).toBe(200);
    expect(aliceDay.body.goal).toBe(1900);
    expect(aliceDay.body.entries).toHaveLength(1);
    expect(aliceDay.body.entries[0].calories).toBe(467);
    expect(
      (await alice.get("/api/tracker?date=2026-12-12")).body.goal,
    ).toBe(1900);

    const updatedEntry = await alice
      .put(`/api/tracker/entries/${entryId}`)
      .send({ ...entry, name: "Овсянка с ягодами", calories: 480 });
    expect(updatedEntry.status).toBe(200);
    expect(updatedEntry.body.entry.calories).toBe(480);

    const bob = request.agent(app);
    const bobRegistration = await bob
      .post("/api/auth/register")
      .send({ email: "bob@example.com", password: "another-safe-password" });
    expect(bobRegistration.status).toBe(201);

    const bobDay = await bob.get(`/api/tracker?date=${date}`);
    expect(bobDay.body.goal).toBe(2000);
    expect(bobDay.body.entries).toEqual([]);
    expect(
      (await bob.get("/api/foods?q=Гру")).body.foods[0].name,
    ).toBe("Груша");
    expect(
      (await bob.delete(`/api/tracker/entries/${entryId}`)).status,
    ).toBe(404);

    const imported = await bob.post("/api/tracker/import").send({
      goal: 1800,
      entriesByDate: {
        "2026-12-10": [
          {
            name: "Яблоко",
            portion: 150,
            calories: 78,
            protein: 0.5,
            carbs: 20.7,
            fat: 0.3,
            meal: "snack",
          },
        ],
      },
    });
    expect(imported.status).toBe(201);
    expect(
      (
        await bob.get("/api/tracker?date=2026-12-10")
      ).body.entries[0].name,
    ).toBe("Яблоко");
    expect(
      (
        await bob
          .post("/api/tracker/import")
          .send({ goal: 2000, entriesByDate: {} })
      ).status,
    ).toBe(409);

    await bob.post("/api/auth/logout");
    expect((await bob.get("/api/auth/me")).status).toBe(401);
    expect(
      (
        await bob
          .post("/api/auth/login")
          .send({ email: "BOB@example.com", password: "another-safe-password" })
      ).status,
    ).toBe(200);
  });

  it("requires authentication and rejects invalid input", async () => {
    const guest = request.agent(app);
    expect((await guest.get("/api/tracker?date=2026-12-11")).status).toBe(401);
    expect(
      (
        await guest
          .post("/api/auth/register")
          .send({ email: "not-an-email", password: "short" })
      ).status,
    ).toBe(400);

    const member = request.agent(app);
    await member
      .post("/api/auth/register")
      .send({ email: "input@example.com", password: "safe-password-123" });
    expect(
      (
        await member
          .post("/api/tracker/entries")
          .send({
            date: "2026-02-30",
            name: "Bad date",
            portion: 100,
            calories: 100,
            protein: 1,
            carbs: 1,
            fat: 1,
            meal: "breakfast",
          })
      ).status,
    ).toBe(400);
  });

  it("persists profiles, personal foods, favorites, recipes, and weight history", async () => {
    const member = request.agent(app);
    await member
      .post("/api/auth/register")
      .send({ email: "personal@example.com", password: "safe-password-123" })
      .expect(201);

    const profile = {
      displayName: "Алекс",
      age: 30,
      heightCm: 178,
      currentWeightKg: 72.5,
      sex: "male",
      activityLevel: "moderate",
      weightGoal: "maintain",
      calorieGoal: 2150,
      proteinGoal: 130,
      carbsGoal: 240,
      fatGoal: 75,
    };
    expect((await member.get("/api/profile").expect(200)).body.profile.calorieGoal)
      .toBe(2000);
    expect(
      (
        await member.put("/api/profile").send(profile).expect(200)
      ).body.profile,
    ).toMatchObject(profile);
    expect(
      (
        await member.get("/api/tracker?date=2026-12-12").expect(200)
      ).body.goal,
    ).toBe(2150);
    const history = await member
      .get("/api/tracker/history?from=2026-12-10&to=2026-12-12")
      .expect(200);
    expect(history.body.days).toHaveLength(3);
    expect(history.body.days[2]).toMatchObject({
      date: "2026-12-12",
      goal: 2150,
      entryCount: 0,
      calories: 0,
    });

    await member
      .put("/api/weight")
      .send({ date: "2026-12-10", weightKg: 72.5 })
      .expect(200);
    await member
      .put("/api/weight")
      .send({ date: "2026-12-11", weightKg: 71.2 })
      .expect(200);
    expect((await member.get("/api/weight").expect(200)).body.measurements).toEqual([
      { id: expect.any(String), date: "2026-12-10", weightKg: 72.5 },
      { id: expect.any(String), date: "2026-12-11", weightKg: 71.2 },
    ]);

    const personalFood = (
      await member
        .post("/api/user-foods")
        .send({
          name: "Овсяные хлопья",
          calories: 389,
          protein: 16.9,
          carbs: 66.3,
          fat: 6.9,
        })
        .expect(201)
    ).body.food;
    await member
      .post("/api/user-foods")
      .send({
        name: "овсяные хлопья",
        calories: 389,
      })
      .expect(409);

    const catalogFoodId = (
      await member.get("/api/foods?q=Груша").expect(200)
    ).body.foods[0].id as string;
    await member
      .put("/api/favorites")
      .send({ foodId: catalogFoodId, source: "catalog", favorite: true })
      .expect(200);
    await member
      .put("/api/favorites")
      .send({ foodId: personalFood.id, source: "custom", favorite: true })
      .expect(200);
    expect((await member.get("/api/favorites").expect(200)).body.foods).toHaveLength(2);
    expect((await member.get("/api/user-foods").expect(200)).body.foods[0].favorite)
      .toBe(true);

    const recipeId = (
      await member
        .post("/api/recipes")
        .send({
          name: "Завтрак с овсянкой",
          servings: 2,
          ingredients: [
            { catalogFoodId, portionGrams: 100 },
            { userFoodId: personalFood.id, portionGrams: 50 },
          ],
        })
        .expect(201)
    ).body.id as string;
    const recipe = (await member.get("/api/recipes").expect(200)).body.recipes[0];
    expect(recipe).toMatchObject({
      id: recipeId,
      servings: 2,
      portion: 75,
      calories: 125.8,
      ingredients: expect.arrayContaining([
        expect.objectContaining({ name: "Груша", portionGrams: 100 }),
        expect.objectContaining({ name: "Овсяные хлопья", portionGrams: 50 }),
      ]),
    });

    await member
      .put(`/api/recipes/${recipeId}`)
      .send({
        name: "Один завтрак",
        servings: 1,
        ingredients: [{ userFoodId: personalFood.id, portionGrams: 50 }],
      })
      .expect(200);
    expect((await member.get("/api/recipes").expect(200)).body.recipes[0].calories)
      .toBe(194.5);
    await member.delete(`/api/user-foods/${personalFood.id}`).expect(409);
    await member.delete(`/api/recipes/${recipeId}`).expect(204);
    await member.delete(`/api/user-foods/${personalFood.id}`).expect(204);
    await member.delete("/api/weight/2026-12-11").expect(204);
    expect((await member.get("/api/profile").expect(200)).body.profile.currentWeightKg)
      .toBe(72.5);

    const otherMember = request.agent(app);
    await otherMember
      .post("/api/auth/register")
      .send({ email: "other-personal@example.com", password: "safe-password-123" })
      .expect(201);
    expect((await otherMember.get("/api/user-foods").expect(200)).body.foods).toEqual(
      [],
    );
    expect((await otherMember.get("/api/weight").expect(200)).body.measurements).toEqual(
      [],
    );
  });
});
