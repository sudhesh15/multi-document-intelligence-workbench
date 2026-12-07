import { ErrorCode, type ErrorCode as ErrorCodeType } from "@workbench/shared";
import { ZodError } from "zod";
import type { ErrorRequestHandler } from "express";

export class AppError extends Error {
  readonly code: ErrorCodeType;
  readonly status: number;
  readonly details?: unknown;

  constructor(
    code: ErrorCodeType,
    message: string,
    status: number,
    details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.status = status;
    if (details !== undefined) this.details = details;
  }
}

const statusByCode: Record<ErrorCodeType, number> = {
  VALIDATION_ERROR: 400,
  RUN_NOT_FOUND: 404,
  DOCUMENT_NOT_FOUND: 404,
  TOO_MANY_FILES: 400,
  FILE_TOO_LARGE: 413,
  UNSUPPORTED_TYPE: 415,
  EMPTY_FILE: 400,
  UNREADABLE_DOCUMENT: 422,
  NO_PARSED_DOCUMENTS: 409,
  PROMPT_INVALID: 400,
  LLM_OUTPUT_INVALID: 502,
  LLM_UNAVAILABLE: 503,
  STORAGE_ERROR: 502,
  INTERNAL_ERROR: 500,
};

export function createAppError(
  code: ErrorCodeType,
  message: string,
  details?: unknown,
): AppError {
  return new AppError(code, message, statusByCode[code], details);
}

export const errorHandler: ErrorRequestHandler = (
  error: unknown,
  _request,
  response,
  _next,
) => {
  void _next;

  if (error instanceof AppError) {
    response.status(error.status).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details === undefined ? {} : { details: error.details }),
      },
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: ErrorCode.enum.VALIDATION_ERROR,
        message: "Request validation failed.",
        details: error.issues.map(({ path, message }) => ({ path, message })),
      },
    });
    return;
  }

  if (isMulterError(error)) {
    if (error.code === "LIMIT_FILE_SIZE") {
      const appError = createAppError(
        "FILE_TOO_LARGE",
        "The uploaded file exceeds the size limit.",
      );
      response.status(appError.status).json({
        error: { code: appError.code, message: appError.message },
      });
      return;
    }

    if (error.code === "LIMIT_FILE_COUNT") {
      const appError = createAppError(
        "TOO_MANY_FILES",
        "The upload contains too many files.",
      );
      response.status(appError.status).json({
        error: { code: appError.code, message: appError.message },
      });
      return;
    }

    const appError = createAppError(
      "VALIDATION_ERROR",
      "The upload request is invalid.",
    );
    response.status(appError.status).json({
      error: { code: appError.code, message: appError.message },
    });
    return;
  }

  response.status(500).json({
    error: {
      code: ErrorCode.enum.INTERNAL_ERROR,
      message: "An unexpected error occurred.",
    },
  });
};

interface MulterLikeError extends Error {
  code: string;
}

function isMulterError(error: unknown): error is MulterLikeError {
  return (
    error instanceof Error &&
    error.name === "MulterError" &&
    "code" in error &&
    typeof error.code === "string"
  );
}
