import { createHash, randomUUID } from "node:crypto";
import { extname } from "node:path";
import type Database from "better-sqlite3";
import type {
  DetectedType,
  DocumentDto,
  ErrorCode as ErrorCodeType,
  UploadItemResult,
} from "@workbench/shared";
import type { AppConfig } from "../config.js";
import { AppError, createAppError } from "../errors.js";
import {
  DocumentRepository,
  type DocumentRecord,
} from "../db/repositories/documentRepository.js";
import { RunRepository } from "../db/repositories/runRepository.js";
import { getParser } from "../parsers/index.js";
import type { StorageProvider } from "../storage/StorageProvider.js";
import {
  sanitizeDisplayName,
  validateFile,
} from "../validation/fileValidator.js";

export interface UploadFileInput {
  originalName: string;
  buffer: Buffer;
  clientMime: string;
}

const supportedTypes = new Set<DetectedType>(["pdf", "txt", "csv"]);

export function toDocumentDto(document: DocumentRecord): DocumentDto {
  return {
    id: document.id,
    originalName: document.originalName,
    detectedType: document.detectedType,
    sizeBytes: document.sizeBytes,
    status: document.status,
    errorMessage: document.errorMessage,
    textLength: document.textLength,
    truncated: document.truncated,
    createdAt: document.createdAt,
  };
}

function getError(error: unknown, fallbackCode: ErrorCodeType): AppError {
  if (error instanceof AppError) return error;
  return createAppError(fallbackCode, "The file could not be processed.");
}

function isUnsupportedExtension(
  originalName: string,
  config: AppConfig,
): boolean {
  const extension = extname(originalName).slice(1).toLowerCase();
  return (
    !config.ALLOWED_EXTENSIONS.includes(extension) ||
    !supportedTypes.has(extension as DetectedType)
  );
}

export class UploadService {
  private readonly documents: DocumentRepository;
  private readonly runs: RunRepository;

  constructor(
    private readonly database: Database.Database,
    private readonly storage: StorageProvider,
    private readonly config: AppConfig,
  ) {
    this.documents = new DocumentRepository(database);
    this.runs = new RunRepository(database);
  }

  async uploadFiles(
    runId: string,
    files: UploadFileInput[],
  ): Promise<UploadItemResult[]> {
    if (!this.runs.getById(runId)) {
      throw createAppError("RUN_NOT_FOUND", "The analysis run was not found.");
    }

    const existingCount = this.documents.countByRunId(runId);
    if (existingCount + files.length > this.config.MAX_FILES_PER_RUN) {
      throw createAppError(
        "TOO_MANY_FILES",
        `A run can contain at most ${this.config.MAX_FILES_PER_RUN} files.`,
      );
    }

    const batchHashes = new Set<string>();
    const settled = await Promise.allSettled(
      files.map((file) => this.processFile(runId, file, batchHashes)),
    );

    return settled.map((result, index) => {
      if (result.status === "fulfilled") return result.value;
      const file = files[index];
      const displayName = sanitizeDisplayName(file?.originalName ?? "unknown");
      return this.failure(
        displayName,
        getError(result.reason, "INTERNAL_ERROR"),
      );
    });
  }

  async deleteDocument(runId: string, documentId: string): Promise<void> {
    const document = this.documents.getById(documentId);
    if (!document || document.runId !== runId) {
      throw createAppError("DOCUMENT_NOT_FOUND", "The document was not found.");
    }

    if (document.storageKey) {
      await this.storage.delete(document.storageKey);
    }

    this.documents.delete(document.id);
  }

  private async processFile(
    runId: string,
    file: UploadFileInput,
    batchHashes: Set<string>,
  ): Promise<UploadItemResult> {
    const displayName = sanitizeDisplayName(file.originalName);
    let validatedFile;

    try {
      validatedFile = await validateFile(file, this.config);
    } catch (error: unknown) {
      const appError = getError(error, "INTERNAL_ERROR");
      if (
        appError.code === "UNSUPPORTED_TYPE" &&
        isUnsupportedExtension(file.originalName, this.config)
      ) {
        return this.recordUnsupported(runId, file, displayName, appError);
      }
      return this.failure(displayName, appError);
    }

    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    if (
      batchHashes.has(sha256) ||
      this.documents.findByRunAndSha256(runId, sha256)
    ) {
      return this.failure(
        displayName,
        createAppError("VALIDATION_ERROR", "This file is already in the run."),
      );
    }
    batchHashes.add(sha256);

    const documentId = randomUUID();
    const storageKey = `runs/${runId}/${documentId}`;
    try {
      await this.storage.put(storageKey, file.buffer, validatedFile.mime);
    } catch (error: unknown) {
      return this.failure(displayName, getError(error, "STORAGE_ERROR"));
    }

    let document: DocumentRecord;
    try {
      document = this.documents.create({
        id: documentId,
        runId,
        originalName: validatedFile.displayName,
        storageDriver: this.storage.driver,
        bucket:
          this.storage.driver === "s3" ? (this.config.S3_BUCKET ?? null) : null,
        storageKey,
        mimeType: file.clientMime || validatedFile.mime,
        detectedType: validatedFile.detectedType,
        sizeBytes: file.buffer.length,
        sha256,
        status: "uploaded",
        errorMessage: null,
        textLength: null,
        truncated: false,
        parsedText: null,
      });
    } catch {
      try {
        await this.storage.delete(storageKey);
      } catch {
        // Preserve the database error as the per-file result.
      }
      if (this.documents.findByRunAndSha256(runId, sha256)) {
        return this.failure(
          displayName,
          createAppError(
            "VALIDATION_ERROR",
            "This file is already in the run.",
          ),
        );
      }
      return this.failure(
        displayName,
        createAppError("STORAGE_ERROR", "The file could not be recorded."),
      );
    }

    try {
      const parsed = await getParser(validatedFile.detectedType).parse(
        file.buffer,
        {
          maxChars: this.config.MAX_CHARS_PER_DOCUMENT,
        },
      );
      const parsedText = parsed.segments
        .map((segment) => segment.text)
        .join("\n");
      this.documents.update(document.id, {
        status: "parsed",
        errorMessage: null,
        textLength: parsedText.length,
        truncated: parsed.truncated,
        parsedText,
      });
      const updated = this.documents.getById(document.id);
      if (!updated) throw new Error("Parsed document could not be read back.");
      return {
        fileName: displayName,
        ok: true,
        document: toDocumentDto(updated),
        error: null,
      };
    } catch (error: unknown) {
      const appError = getError(error, "UNREADABLE_DOCUMENT");
      this.documents.update(document.id, {
        status: "failed",
        errorMessage: appError.message,
      });
      const updated = this.documents.getById(document.id);
      return {
        fileName: displayName,
        ok: false,
        document: updated ? toDocumentDto(updated) : toDocumentDto(document),
        error: { code: appError.code, message: appError.message },
      };
    }
  }

  private recordUnsupported(
    runId: string,
    file: UploadFileInput,
    displayName: string,
    error: AppError,
  ): UploadItemResult {
    try {
      const document = this.documents.create({
        runId,
        originalName: displayName,
        storageDriver: this.storage.driver,
        bucket: null,
        storageKey: null,
        mimeType: file.clientMime || null,
        detectedType: null,
        sizeBytes: file.buffer.length,
        sha256: null,
        status: "unsupported",
        errorMessage: error.message,
        textLength: null,
        truncated: false,
        parsedText: null,
      });
      return {
        fileName: displayName,
        ok: false,
        document: toDocumentDto(document),
        error: { code: error.code, message: error.message },
      };
    } catch {
      return this.failure(displayName, error);
    }
  }

  private failure(fileName: string, error: AppError): UploadItemResult {
    return {
      fileName,
      ok: false,
      document: null,
      error: { code: error.code, message: error.message },
    };
  }
}
