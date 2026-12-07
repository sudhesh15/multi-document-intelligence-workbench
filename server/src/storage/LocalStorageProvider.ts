import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, win32 } from "node:path";
import { AppError } from "../errors.js";
import type { StorageProvider } from "./StorageProvider.js";

export class LocalStorageProvider implements StorageProvider {
  readonly driver = "local" as const;
  private readonly rootDirectory: string;

  constructor(directory: string) {
    this.rootDirectory = resolve(directory);
  }

  async put(key: string, body: Buffer, _contentType: string): Promise<void> {
    void _contentType;
    const filePath = this.resolveKey(key);

    try {
      await mkdir(dirname(filePath), { recursive: true });
      await writeFile(filePath, body, { flag: "w" });
    } catch {
      throw new AppError("STORAGE_ERROR", "Could not store the file.", 502);
    }
  }

  async get(key: string): Promise<Buffer> {
    const filePath = this.resolveKey(key);

    try {
      return await readFile(filePath);
    } catch {
      throw new AppError("STORAGE_ERROR", "Could not retrieve the file.", 502);
    }
  }

  async delete(key: string): Promise<void> {
    const filePath = this.resolveKey(key);

    try {
      await rm(filePath, { force: true });
    } catch {
      throw new AppError("STORAGE_ERROR", "Could not delete the file.", 502);
    }
  }

  private resolveKey(key: string): string {
    if (
      key.length === 0 ||
      key.includes("..") ||
      isAbsolute(key) ||
      win32.isAbsolute(key)
    ) {
      throw new AppError("STORAGE_ERROR", "Invalid storage key.", 502);
    }

    const filePath = resolve(this.rootDirectory, key);
    const relativePath = relative(this.rootDirectory, filePath);
    if (relativePath.startsWith("..") || isAbsolute(relativePath)) {
      throw new AppError("STORAGE_ERROR", "Invalid storage key.", 502);
    }

    return filePath;
  }
}
