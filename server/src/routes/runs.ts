import type Database from "better-sqlite3";
import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import multer from "multer";
import { z } from "zod";
import { AnalyzeRequest, RunDto } from "@workbench/shared";
import type { AppConfig } from "../config.js";
import { DocumentRepository } from "../db/repositories/documentRepository.js";
import { RunRepository } from "../db/repositories/runRepository.js";
import { createAppError } from "../errors.js";
import type { LLMProvider } from "../llm/LLMProvider.js";
import { AnalysisService } from "../pipeline/analyzeRun.js";
import {
  UploadService,
  toDocumentDto,
  type UploadFileInput,
} from "../services/uploadService.js";
import type { StorageProvider } from "../storage/StorageProvider.js";

export interface RunsRouterDependencies {
  config: AppConfig;
  database: Database.Database;
  storage: StorageProvider;
  llm: LLMProvider;
}

const runIdSchema = z.string().uuid();
const documentIdSchema = z.string().uuid();

export function createRunsRouter(dependencies: RunsRouterDependencies): Router {
  const { config, database, storage, llm } = dependencies;
  const router = Router();
  const runs = new RunRepository(database);
  const documents = new DocumentRepository(database);
  const uploads = new UploadService(database, storage, config);
  const analysis = new AnalysisService(database, storage, config, llm);
  const multipart = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: config.MAX_FILE_SIZE_MB * 1024 * 1024,
      files: config.MAX_FILES_PER_RUN,
    },
  });
  const uploadRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Too many upload requests. Try again later.",
        },
      });
    },
  });
  const analyzeRateLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({
        error: {
          code: "VALIDATION_ERROR",
          message: "Too many analysis requests. Try again later.",
        },
      });
    },
  });

  router.param("runId", (request, _response, next, value) => {
    try {
      const runId = runIdSchema.parse(value);
      if (!runs.getById(runId)) {
        next(
          createAppError("RUN_NOT_FOUND", "The analysis run was not found."),
        );
        return;
      }
      next();
    } catch (error: unknown) {
      next(error);
    }
  });

  router.post("/", (_request, response) => {
    const run = runs.create();
    response.status(201).json(
      RunDto.parse({
        id: run.id,
        prompt: run.prompt,
        status: run.status,
        errorMessage: run.errorMessage,
        llmProvider: run.llmProvider,
        model: run.model,
        documents: [],
        result: null,
        createdAt: run.createdAt,
        completedAt: run.completedAt,
      }),
    );
  });

  router.get("/:runId", (request, response) => {
    const runId = runIdSchema.parse(request.params.runId);
    const run = runs.getById(runId);
    if (!run) {
      throw createAppError("RUN_NOT_FOUND", "The analysis run was not found.");
    }

    response.json(
      RunDto.parse({
        id: run.id,
        prompt: run.prompt,
        status: run.status,
        errorMessage: run.errorMessage,
        llmProvider: run.llmProvider,
        model: run.model,
        documents: documents.listByRunId(runId).map(toDocumentDto),
        result: analysis.getResult(runId),
        createdAt: run.createdAt,
        completedAt: run.completedAt,
      }),
    );
  });

  router.post(
    "/:runId/documents",
    uploadRateLimit,
    multipart.array("files"),
    async (request, response) => {
      const runId = runIdSchema.parse(request.params.runId);
      const files = Array.isArray(request.files) ? request.files : [];
      if (files.length === 0) {
        throw createAppError(
          "VALIDATION_ERROR",
          "Choose at least one file to upload.",
        );
      }

      const uploadFiles: UploadFileInput[] = files.map((file) => ({
        originalName: file.originalname,
        buffer: file.buffer,
        clientMime: file.mimetype,
      }));
      const results = await uploads.uploadFiles(runId, uploadFiles);
      response.json({ results });
    },
  );

  router.delete("/:runId/documents/:documentId", async (request, response) => {
    const runId = runIdSchema.parse(request.params.runId);
    const documentId = documentIdSchema.parse(request.params.documentId);
    await uploads.deleteDocument(runId, documentId);
    response.status(204).end();
  });

  router.post(
    "/:runId/analyze",
    analyzeRateLimit,
    async (request, response) => {
      const runId = runIdSchema.parse(request.params.runId);
      const { prompt } = AnalyzeRequest.parse(request.body);
      const result = await analysis.analyze(runId, prompt);
      const run = runs.getById(runId);
      if (!run) {
        throw createAppError(
          "RUN_NOT_FOUND",
          "The analysis run was not found.",
        );
      }

      response.json(
        RunDto.parse({
          id: run.id,
          prompt: run.prompt,
          status: run.status,
          errorMessage: run.errorMessage,
          llmProvider: run.llmProvider,
          model: run.model,
          documents: documents.listByRunId(runId).map(toDocumentDto),
          result,
          createdAt: run.createdAt,
          completedAt: run.completedAt,
        }),
      );
    },
  );

  return router;
}
