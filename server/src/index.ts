import dotenv from "dotenv";
import { fileURLToPath } from "node:url";
import { URL } from "node:url";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db/connection.js";
import { createStorageProvider } from "./storage/index.js";

dotenv.config({ path: fileURLToPath(new URL("../../.env", import.meta.url)) });

const config = loadConfig();
const database = openDatabase(config.DATABASE_PATH);
const storage = createStorageProvider(config);
const app = createApp(config, { database, storage });

const server = app.listen(config.PORT, () => {
  console.log(`Server listening on port ${config.PORT}`);
});

function shutdown(): void {
  server.close(() => {
    database.close();
    process.exit(0);
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
