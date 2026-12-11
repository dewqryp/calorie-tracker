process.env.DATABASE_URL ??=
  "postgresql://calorie_app:calorie_dev_password@localhost:5432/calorie_tracker";
process.env.SESSION_SECRET ??=
  "local-test-secret-change-me-before-deploying";
