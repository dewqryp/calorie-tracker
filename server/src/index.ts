import { createApp } from "./app.js";
import { config } from "./config.js";
import { pool } from "./database.js";

const app = createApp(pool);
const server = app.listen(config.PORT, () => {
  console.info(`API listening on port ${config.PORT}.`);
});

function shutdown(): void {
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
