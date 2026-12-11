import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { parseUsdaArchive } from "./usda.js";

function createArchive() {
  return zipSync({
    "dataset/food.csv": strToU8(
      [
        '"fdc_id","description","food_category_id"',
        '"1","Sample food","1"',
        '"2","No calories","1"',
      ].join("\n"),
    ),
    "dataset/food_nutrient.csv": strToU8(
      [
        '"fdc_id","nutrient_id","amount"',
        '"1","2047","123.45"',
        '"1","1003","12.34"',
        '"1","1005","23.45"',
        '"1","1004","4.56"',
        '"2","1003","5"',
      ].join("\n"),
    ),
    "dataset/nutrient.csv": strToU8(
      [
        '"id","name","unit_name"',
        '"2047","Energy (Atwater General Factors)","KCAL"',
        '"1003","Protein","G"',
        '"1005","Carbohydrate, by difference","G"',
        '"1004","Total lipid (fat)","G"',
      ].join("\n"),
    ),
    "dataset/food_category.csv": strToU8(
      ['"id","description"', '"1","Dairy and Egg Products"'].join("\n"),
    ),
  });
}

describe("USDA archive parser", () => {
  it("extracts per-100g nutrition, translates categories, and skips foods without calories", () => {
    expect(parseUsdaArchive(createArchive(), "USDA test")).toEqual([
      {
        externalId: 1,
        name: "Sample food",
        category: "Молочные продукты и яйца",
        calories: 123.5,
        protein: 12.3,
        carbs: 23.5,
        fat: 4.6,
        source: "USDA test",
      },
    ]);
  });

  it("fails clearly when a required USDA table is missing", () => {
    expect(() =>
      parseUsdaArchive(zipSync({ "dataset/food.csv": strToU8('"fdc_id"\n"1"') }), "USDA test"),
    ).toThrow("USDA archive is missing food_nutrient.csv.");
  });
});
