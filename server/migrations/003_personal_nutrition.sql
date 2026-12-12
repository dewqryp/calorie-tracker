CREATE TABLE user_profiles (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT '' CHECK (LENGTH(display_name) <= 80),
  age SMALLINT CHECK (age BETWEEN 13 AND 120),
  height_cm NUMERIC(5, 1) CHECK (height_cm BETWEEN 80 AND 250),
  current_weight_kg NUMERIC(5, 1) CHECK (current_weight_kg BETWEEN 25 AND 350),
  sex TEXT NOT NULL DEFAULT 'unspecified'
    CHECK (sex IN ('female', 'male', 'unspecified')),
  activity_level TEXT NOT NULL DEFAULT 'moderate'
    CHECK (activity_level IN ('sedentary', 'light', 'moderate', 'high', 'very_high')),
  weight_goal TEXT NOT NULL DEFAULT 'maintain'
    CHECK (weight_goal IN ('maintain', 'lose', 'gain')),
  calorie_goal INTEGER NOT NULL DEFAULT 2000 CHECK (calorie_goal BETWEEN 1 AND 10000),
  protein_goal NUMERIC(6, 1) NOT NULL DEFAULT 110 CHECK (protein_goal BETWEEN 0 AND 1000),
  carbs_goal NUMERIC(6, 1) NOT NULL DEFAULT 220 CHECK (carbs_goal BETWEEN 0 AND 1000),
  fat_goal NUMERIC(6, 1) NOT NULL DEFAULT 70 CHECK (fat_goal BETWEEN 0 AND 1000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO user_profiles (user_id, calorie_goal)
SELECT id, default_calorie_goal FROM users
ON CONFLICT (user_id) DO NOTHING;

CREATE TABLE weight_measurements (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  measurement_date DATE NOT NULL,
  weight_kg NUMERIC(5, 1) NOT NULL CHECK (weight_kg BETWEEN 25 AND 350),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, measurement_date)
);

CREATE INDEX weight_measurements_user_date_idx
  ON weight_measurements (user_id, measurement_date DESC);

CREATE TABLE user_foods (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) BETWEEN 1 AND 100),
  category TEXT NOT NULL DEFAULT 'Мои продукты' CHECK (LENGTH(category) <= 100),
  calories NUMERIC(8, 1) NOT NULL CHECK (calories BETWEEN 0 AND 10000),
  protein NUMERIC(8, 1) NOT NULL DEFAULT 0 CHECK (protein BETWEEN 0 AND 1000),
  carbs NUMERIC(8, 1) NOT NULL DEFAULT 0 CHECK (carbs BETWEEN 0 AND 1000),
  fat NUMERIC(8, 1) NOT NULL DEFAULT 0 CHECK (fat BETWEEN 0 AND 1000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX user_foods_name_unique_idx
  ON user_foods (user_id, LOWER(name));

CREATE TABLE favorite_foods (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  food_catalog_id UUID REFERENCES food_catalog(id) ON DELETE CASCADE,
  user_food_id UUID REFERENCES user_foods(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (num_nonnulls(food_catalog_id, user_food_id) = 1)
);

CREATE UNIQUE INDEX favorite_catalog_food_unique_idx
  ON favorite_foods (user_id, food_catalog_id) WHERE food_catalog_id IS NOT NULL;
CREATE UNIQUE INDEX favorite_user_food_unique_idx
  ON favorite_foods (user_id, user_food_id) WHERE user_food_id IS NOT NULL;

CREATE TABLE recipes (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) BETWEEN 1 AND 100),
  servings NUMERIC(6, 1) NOT NULL DEFAULT 1 CHECK (servings BETWEEN 0.1 AND 100),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX recipes_user_created_idx ON recipes (user_id, created_at, id);

CREATE TABLE recipe_ingredients (
  id UUID PRIMARY KEY,
  recipe_id UUID NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  food_catalog_id UUID REFERENCES food_catalog(id) ON DELETE RESTRICT,
  user_food_id UUID REFERENCES user_foods(id) ON DELETE RESTRICT,
  portion_grams NUMERIC(8, 1) NOT NULL CHECK (portion_grams BETWEEN 0.1 AND 10000),
  CHECK (num_nonnulls(food_catalog_id, user_food_id) = 1)
);

CREATE INDEX recipe_ingredients_recipe_idx ON recipe_ingredients (recipe_id, id);
