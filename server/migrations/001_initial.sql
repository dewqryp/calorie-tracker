CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  default_calorie_goal INTEGER NOT NULL DEFAULT 2000
    CHECK (default_calorie_goal BETWEEN 1 AND 10000),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX users_email_unique_idx ON users (LOWER(email));

CREATE TABLE user_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX user_sessions_user_idx ON user_sessions (user_id);
CREATE INDEX user_sessions_expiry_idx ON user_sessions (expires_at);

CREATE TABLE food_entries (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entry_date DATE NOT NULL,
  meal TEXT NOT NULL CHECK (meal IN ('breakfast', 'lunch', 'dinner', 'snack')),
  name TEXT NOT NULL CHECK (LENGTH(TRIM(name)) BETWEEN 1 AND 100),
  portion NUMERIC(8, 1) NOT NULL CHECK (portion > 0),
  calories NUMERIC(8, 1) NOT NULL CHECK (calories >= 0),
  protein NUMERIC(8, 1) NOT NULL DEFAULT 0 CHECK (protein >= 0),
  carbs NUMERIC(8, 1) NOT NULL DEFAULT 0 CHECK (carbs >= 0),
  fat NUMERIC(8, 1) NOT NULL DEFAULT 0 CHECK (fat >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX food_entries_user_date_idx
  ON food_entries (user_id, entry_date, created_at, id);

CREATE TABLE daily_goals (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  goal_date DATE NOT NULL,
  calorie_goal INTEGER NOT NULL CHECK (calorie_goal BETWEEN 1 AND 10000),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, goal_date)
);

CREATE TABLE food_catalog (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  serving_grams NUMERIC(8, 1) NOT NULL CHECK (serving_grams > 0),
  calories NUMERIC(8, 1) NOT NULL CHECK (calories >= 0),
  protein NUMERIC(8, 1) NOT NULL CHECK (protein >= 0),
  carbs NUMERIC(8, 1) NOT NULL CHECK (carbs >= 0),
  fat NUMERIC(8, 1) NOT NULL CHECK (fat >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (name)
);

CREATE INDEX food_catalog_name_idx ON food_catalog (LOWER(name));
