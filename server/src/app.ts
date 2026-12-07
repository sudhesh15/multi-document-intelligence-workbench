import express from "express";
import type { AppConfig } from "./config.js";
import { errorHandler } from "./errors.js";
import { createHealthRouter } from "./routes/health.js";

export function createApp(config: AppConfig) {
  const app = express();

  app.use(express.json());
  app.use("/api", createHealthRouter(config));
  app.use(errorHandler);

  return app;
}
