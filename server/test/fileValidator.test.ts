import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";
import { AppError } from "../src/errors.js";
import {
  sanitizeDisplayName,
  validateFile,
} from "../src/validation/fileValidator.js";

const config = loadConfig({});

describe("validateFile", () => {
  it("rejects an empty buffer", async () => {
    await expect(
      validateFile(
        {
          originalName: "empty.txt",
          buffer: Buffer.alloc(0),
          clientMime: "text/plain",
        },
        config,
      ),
    ).rejects.toMatchObject<AppError>({ code: "EMPTY_FILE" });
  });

  it("rejects a file over the configured size limit", async () => {
    const smallLimitConfig = loadConfig({ MAX_FILE_SIZE_MB: "0.001" });
    const oversizedBuffer = Buffer.alloc(1100, "a");

    await expect(
      validateFile(
        {
          originalName: "large.txt",
          buffer: oversizedBuffer,
          clientMime: "text/plain",
        },
        smallLimitConfig,
      ),
    ).rejects.toMatchObject<AppError>({ code: "FILE_TOO_LARGE" });
  });

  it("rejects unsupported extensions", async () => {
    await expect(
      validateFile(
        {
          originalName: "document.exe",
          buffer: Buffer.from("data"),
          clientMime: "text/plain",
        },
        config,
      ),
    ).rejects.toMatchObject<AppError>({ code: "UNSUPPORTED_TYPE" });
  });

  it("rejects a binary file renamed to text", async () => {
    const zipHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]);

    await expect(
      validateFile(
        {
          originalName: "renamed.txt",
          buffer: zipHeader,
          clientMime: "text/plain",
        },
        config,
      ),
    ).rejects.toMatchObject<AppError>({ code: "UNSUPPORTED_TYPE" });
  });

  it("rejects text containing a NUL byte in the initial scan window", async () => {
    await expect(
      validateFile(
        {
          originalName: "binary.csv",
          buffer: Buffer.from("a,b\u0000c,d"),
          clientMime: "text/csv",
        },
        config,
      ),
    ).rejects.toMatchObject<AppError>({ code: "UNSUPPORTED_TYPE" });
  });

  it("requires PDF magic bytes", async () => {
    await expect(
      validateFile(
        {
          originalName: "document.pdf",
          buffer: Buffer.from("plain text"),
          clientMime: "application/pdf",
        },
        config,
      ),
    ).rejects.toMatchObject<AppError>({ code: "UNSUPPORTED_TYPE" });
  });

  it("accepts supported files based on their content, not the client MIME", async () => {
    const pdf = await validateFile(
      {
        originalName: "document.PDF",
        buffer: Buffer.from("%PDF-1.7\nvalid fixture text"),
        clientMime: "text/plain",
      },
      config,
    );
    const text = await validateFile(
      {
        originalName: "notes.txt",
        buffer: Buffer.from("Label: Value\n", "utf8"),
        clientMime: "application/octet-stream",
      },
      config,
    );
    const csv = await validateFile(
      {
        originalName: "rows.csv",
        buffer: Buffer.from("name,value\na,1\n", "utf8"),
        clientMime: "application/octet-stream",
      },
      config,
    );

    expect(pdf).toMatchObject({ detectedType: "pdf", mime: "application/pdf" });
    expect(text).toMatchObject({ detectedType: "txt", mime: "text/plain" });
    expect(csv).toMatchObject({ detectedType: "csv", mime: "text/csv" });
  });

  it("removes path separators and control characters from display names", () => {
    expect(sanitizeDisplayName("folder\\sub/na\u0000me.txt")).toBe("name.txt");
    expect(sanitizeDisplayName("a".repeat(250))).toHaveLength(200);
  });
});
