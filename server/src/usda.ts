import { parse as parseCsv } from "csv-parse/sync";
import { strFromU8, unzipSync } from "fflate";

export type ImportedFood = {
  externalId: number;
  name: string;
  category: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  source: string;
};

type NutrientRecord = {
  id: string;
  name: string;
  unit_name: string;
};

type FoodRecord = {
  fdc_id: string;
  description: string;
  food_category_id: string;
};

type FoodNutrientRecord = {
  fdc_id: string;
  nutrient_id: string;
  amount: string;
};

type FoodCategoryRecord = {
  id: string;
  description: string;
};

type NutrientValues = {
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
};

const categoryTranslations: Record<string, string> = {
  "Baby Foods": "Детское питание",
  "Baked Products": "Выпечка",
  Beverages: "Напитки",
  "Breakfast Cereals": "Завтраки и хлопья",
  "Cereal Grains and Pasta": "Крупы и макароны",
  "Dairy and Egg Products": "Молочные продукты и яйца",
  "Fast Foods": "Фастфуд",
  "Fats and Oils": "Масла",
  "Finfish and Shellfish Products": "Рыба и морепродукты",
  "Fruits and Fruit Juices": "Фрукты и соки",
  "Lamb, Veal, and Game Products": "Ягнятина и дичь",
  "Legumes and Legume Products": "Бобовые",
  "Meals, Entrees, and Side Dishes": "Готовые блюда и гарниры",
  "Nut and Seed Products": "Орехи и семена",
  "Poultry Products": "Птица",
  "Pork Products": "Свинина",
  "Restaurant Foods": "Ресторанная еда",
  "Sausages and Luncheon Meats": "Колбасы и мясные изделия",
  "Snacks": "Закуски",
  "Soups, Sauces, and Gravies": "Супы и соусы",
  "Spices and Herbs": "Специи и травы",
  Sweets: "Сладости",
  "Vegetables and Vegetable Products": "Овощи",
  "Beef Products": "Говядина",
};

function readCsv<T>(
  files: Record<string, Uint8Array>,
  filename: string,
): T[] {
  const entry = Object.entries(files).find(
    ([name]) => name.split("/").at(-1) === filename,
  );
  if (!entry) {
    throw new Error(`USDA archive is missing ${filename}.`);
  }
  return parseCsv(strFromU8(entry[1]), {
    bom: true,
    columns: true,
    skip_empty_lines: true,
    trim: true,
  }) as T[];
}

function findNutrientId(
  nutrients: NutrientRecord[],
  names: string[],
  unit: string,
): string | undefined {
  const candidates = new Set(names.map((name) => name.toLowerCase()));
  return nutrients.find(
    (nutrient) =>
      candidates.has(nutrient.name.trim().toLowerCase()) &&
      nutrient.unit_name.trim().toLowerCase() === unit.toLowerCase(),
  )?.id;
}

function toNutritionValue(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || value < 0) return 0;
  return Math.round(value * 10) / 10;
}

export function parseUsdaArchive(
  archive: Uint8Array,
  source: string,
): ImportedFood[] {
  const files = unzipSync(archive);
  const foods = readCsv<FoodRecord>(files, "food.csv");
  const foodNutrients = readCsv<FoodNutrientRecord>(
    files,
    "food_nutrient.csv",
  );
  const nutrients = readCsv<NutrientRecord>(files, "nutrient.csv");
  const categories = readCsv<FoodCategoryRecord>(files, "food_category.csv");

  const energyId =
    findNutrientId(nutrients, ["Energy"], "KCAL") ??
    findNutrientId(
      nutrients,
      ["Energy (Atwater Specific Factors)", "Energy (Atwater General Factors)"],
      "KCAL",
    );
  const proteinId = findNutrientId(nutrients, ["Protein"], "G");
  const carbsId = findNutrientId(
    nutrients,
    ["Carbohydrate, by difference"],
    "G",
  );
  const fatId = findNutrientId(nutrients, ["Total lipid (fat)"], "G");

  if (!energyId || !proteinId || !carbsId || !fatId) {
    throw new Error("USDA archive does not contain the required calorie and macro nutrients.");
  }

  const requiredNutrients = new Map<string, keyof NutrientValues>([
    [energyId, "calories"],
    [proteinId, "protein"],
    [carbsId, "carbs"],
    [fatId, "fat"],
  ]);
  const valuesByFood = new Map<number, NutrientValues>();

  for (const row of foodNutrients) {
    const externalId = Number(row.fdc_id);
    const field = requiredNutrients.get(row.nutrient_id);
    const amount = Number(row.amount);
    if (
      !field ||
      !Number.isSafeInteger(externalId) ||
      !Number.isFinite(amount) ||
      amount < 0
    ) {
      continue;
    }

    const values = valuesByFood.get(externalId) ?? {};
    if (values[field] === undefined) values[field] = amount;
    valuesByFood.set(externalId, values);
  }

  const categoryById = new Map(
    categories.map((category) => [category.id, category.description]),
  );

  return foods.flatMap((food) => {
    const externalId = Number(food.fdc_id);
    const name = food.description.trim().replace(/\s+/g, " ");
    const values = valuesByFood.get(externalId);
    if (
      !Number.isSafeInteger(externalId) ||
      !name ||
      !values ||
      values.calories === undefined ||
      values.calories > 10000
    ) {
      return [];
    }

    const macros = [values.protein, values.carbs, values.fat];
    if (macros.some((value) => value !== undefined && value > 1000)) return [];

    const sourceCategory = categoryById.get(food.food_category_id);
    return [
      {
        externalId,
        name,
        category: sourceCategory
          ? (categoryTranslations[sourceCategory] ?? "Другие продукты")
          : "Другие продукты",
        calories: toNutritionValue(values.calories),
        protein: toNutritionValue(values.protein),
        carbs: toNutritionValue(values.carbs),
        fat: toNutritionValue(values.fat),
        source,
      },
    ];
  });
}
