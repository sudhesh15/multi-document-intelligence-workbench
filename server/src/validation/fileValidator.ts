import { extname } from "node:path";
import { fileTypeFromBuffer } from "file-type";
import type { DetectedType } from "@workbench/shared";
import type { AppConfig } from "../config.js";
import { AppError } from "../errors.js";

export interface FileValidationInput {
  originalName: string;
  buffer: Buffer;
  clientMime: string;
}

export interface ValidatedFile {
  detectedType: DetectedType;
  mime: string;
  displayName: string;
}

const mimeByType: Record<DetectedType, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  csv: "text/csv",
};

export function sanitizeDisplayName(originalName: string): string {
  const basename = originalName.split(/[\\/]/).at(-1) ?? "";
  const withoutControlCharacters = Array.from(basename)
    .filter((character) => {
      const codePoint = character.codePointAt(0) ?? 0;
      return !(codePoint <= 0x1f || (codePoint >= 0x7f && codePoint <= 0x9f));
    })
    .join("");
  return withoutControlCharacters.slice(0, 200);
}

export async function validateFile(
  input: FileValidationInput,
  config: AppConfig,
): Promise<ValidatedFile> {
  const { buffer, originalName } = input;
  void input.clientMime;

  if (buffer.length === 0) {
    throw new AppError("EMPTY_FILE", "The uploaded file is empty.", 400);
  }

  const maxBytes = config.MAX_FILE_SIZE_MB * 1024 * 1024;
  if (buffer.length > maxBytes) {
    throw new AppError(
      "FILE_TOO_LARGE",
      "The uploaded file exceeds the size limit.",
      413,
    );
  }

  const extension = extname(originalName).slice(1).toLowerCase();
  if (!config.ALLOWED_EXTENSIONS.includes(extension)) {
    throw new AppError(
      "UNSUPPORTED_TYPE",
      "This file type is not supported.",
      415,
    );
  }

  if (extension !== "pdf" && extension !== "txt" && extension !== "csv") {
    throw new AppError(
      "UNSUPPORTED_TYPE",
      "This file type is not supported.",
      415,
    );
  }

  const detectedFileType = await fileTypeFromBuffer(buffer);
  if (extension === "pdf") {
    if (detectedFileType?.mime !== "application/pdf") {
      throw new AppError(
        "UNSUPPORTED_TYPE",
        "The file content does not match its extension.",
        415,
      );
    }
  } else {
    if (detectedFileType || buffer.subarray(0, 8 * 1024).includes(0)) {
      throw new AppError(
        "UNSUPPORTED_TYPE",
        "The file content does not match plain text.",
        415,
      );
    }
  }

  const detectedType: DetectedType = extension;
  return {
    detectedType,
    mime: mimeByType[detectedType],
    displayName: sanitizeDisplayName(originalName),
  };
}
