import { randomUUID } from "node:crypto";
import { pool } from "./database.js";
import { runMigrations } from "./migrations.js";
import { parseUsdaArchive, type ImportedFood } from "./usda.js";

const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
const DATASETS = [
  {
    name: "Foundation Foods",
    source: "USDA Foundation Foods 2026-10",
    url: "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_csv_2026-10-29.zip?v=2",
  },
  {
    name: "SR Legacy",
    source: "USDA SR Legacy 2018-04",
    url: "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip",
  },
] as const;

async function downloadDataset(
  dataset: (typeof DATASETS)[number],
): Promise<ImportedFood[]> {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      console.info(`Downloading USDA ${dataset.name}…`);
      const downloadUrl = new URL(dataset.url);
      downloadUrl.searchParams.set("cacheBust", `${Date.now()}-${attempt}`);
      const response = await fetch(downloadUrl, {
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache",
          Pragma: "no-cache",
        },
        signal: AbortSignal.timeout(120_000),
      });
      if (!response.ok) {
        throw new Error(
          `USDA ${dataset.name} download failed with HTTP ${response.status}.`,
        );
      }

      const contentLength = Number(response.headers.get("content-length"));
      if (Number.isFinite(contentLength) && contentLength > MAX_ARCHIVE_BYTES) {
        throw new Error(`USDA ${dataset.name} archive exceeds the 100 MB limit.`);
      }

      const archive = new Uint8Array(await response.arrayBuffer());
      if (archive.byteLength > MAX_ARCHIVE_BYTES) {
        throw new Error(`USDA ${dataset.name} archive exceeds the 100 MB limit.`);
      }
      const importedFoods = parseUsdaArchive(archive, dataset.source);
      if (importedFoods.length < 100) {
        throw new Error(
          `USDA ${dataset.name} archive contained only ${importedFoods.length} usable foods; refusing to import incomplete data.`,
        );
      }
      console.info(
        `Parsed ${importedFoods.length.toLocaleString()} USDA ${dataset.name} foods.`,
      );
      return importedFoods;
    } catch (error) {
      if (attempt === 2) throw error;
      console.warn(
        `USDA ${dataset.name} download attempt ${attempt} failed; retrying.`,
      );
    }
  }

  throw new Error(`USDA ${dataset.name} could not be downloaded.`);
}

function normalizeName(name: string): string {
  return name.normalize("NFKC").trim().replace(/\s+/g, " ").toLocaleLowerCase("en-US");
}

async function importFoods(foods: ImportedFood[]): Promise<void> {
  const client = await pool.connect();
  let inserted = 0;

  try {
    await client.query("BEGIN");
    for (let offset = 0; offset < foods.length; offset += 250) {
      const batch = foods.slice(offset, offset + 250);
      const values: Array<string | number> = [];
      const rows = batch.map((food, index) => {
        const start = index * 10;
        values.push(
          randomUUID(),
          food.name,
          food.category,
          100,
          food.calories,
          food.protein,
          food.carbs,
          food.fat,
          food.source,
          food.externalId,
        );
        return `(${Array.from({ length: 10 }, (_, column) => `$${start + column + 1}`).join(", ")})`;
      });

      const result = await client.query(
        `INSERT INTO food_catalog
           (id, name, category, serving_grams, calories, protein, carbs, fat, source, external_id)
         VALUES ${rows.join(", ")}
         ON CONFLICT (name) DO UPDATE SET
           category = EXCLUDED.category,
           serving_grams = EXCLUDED.serving_grams,
           calories = EXCLUDED.calories,
           protein = EXCLUDED.protein,
           carbs = EXCLUDED.carbs,
           fat = EXCLUDED.fat,
           source = EXCLUDED.source,
           external_id = EXCLUDED.external_id`,
        values,
      );
      inserted += result.rowCount ?? 0;
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  console.info(`Imported or refreshed ${inserted.toLocaleString()} distinct USDA foods.`);
}

async function main(): Promise<void> {
  await runMigrations(pool);

  if (!process.argv.includes("--refresh")) {
    const existing = await pool.query<{ count: string }>(
      "SELECT COUNT(*) AS count FROM food_catalog WHERE source LIKE 'USDA %'",
    );
    if (Number(existing.rows[0]?.count ?? 0) > 0) {
      console.info("USDA catalog is already populated. Use --refresh to download and update it.");
      return;
    }
  }

  const byName = new Map<string, ImportedFood>();
  for (const dataset of DATASETS) {
    const foods = await downloadDataset(dataset);
    for (const food of foods) {
      const key = normalizeName(food.name);
      if (!byName.has(key)) byName.set(key, food);
    }
  }

  const foods = [...byName.values()];
  if (foods.length < 5000) {
    throw new Error(
      `Only ${foods.length.toLocaleString()} distinct foods were parsed; refusing to replace the catalog with an incomplete dataset.`,
    );
  }

  await importFoods(foods);
  const count = await pool.query<{ count: string }>(
    "SELECT COUNT(*) AS count FROM food_catalog",
  );
  console.info(
    `Food catalog now contains ${Number(count.rows[0]?.count ?? 0).toLocaleString()} foods.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error("USDA food catalog import failed.", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
