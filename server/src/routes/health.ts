import { Router } from "express";
import type { AppConfig } from "../config.js";

export function createHealthRouter(config: AppConfig): Router {
  const router = Router();

  router.get("/health", (_request, response) => {
    response.json({
      status: "ok",
      storage: config.STORAGE_DRIVER,
      llm: config.LLM_PROVIDER,
    });
  });

  return router;
}
