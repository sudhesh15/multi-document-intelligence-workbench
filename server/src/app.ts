import express from "express";
import type Database from "better-sqlite3";
import type { AppConfig } from "./config.js";
import { errorHandler } from "./errors.js";
import { createHealthRouter } from "./routes/health.js";
import { createRunsRouter } from "./routes/runs.js";
import type { StorageProvider } from "./storage/StorageProvider.js";

export interface AppDependencies {
  database: Database.Database;
  storage: StorageProvider;
}

export function createApp(config: AppConfig, dependencies: AppDependencies) {
  const app = express();

  app.use(express.json());
  app.use("/api", createHealthRouter(config));
  app.use("/api/runs", createRunsRouter({ config, ...dependencies }));
  app.use(errorHandler);

  return app;
}
