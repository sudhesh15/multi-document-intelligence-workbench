import express from "express";
import type Database from "better-sqlite3";
import type { AppConfig } from "./config.js";
import { errorHandler } from "./errors.js";
import { createHealthRouter } from "./routes/health.js";
import { createRunsRouter } from "./routes/runs.js";
import type { StorageProvider } from "./storage/StorageProvider.js";
import { createLlmProvider } from "./llm/index.js";
import type { LLMProvider } from "./llm/LLMProvider.js";

export interface AppDependencies {
  database: Database.Database;
  storage: StorageProvider;
  llm?: LLMProvider;
}

export function createApp(config: AppConfig, dependencies: AppDependencies) {
  const app = express();
  const llm = dependencies.llm ?? createLlmProvider(config);

  app.use(express.json());
  app.use("/api", createHealthRouter(config));
  app.use("/api/runs", createRunsRouter({ ...dependencies, config, llm }));
  app.use(errorHandler);

  return app;
}
