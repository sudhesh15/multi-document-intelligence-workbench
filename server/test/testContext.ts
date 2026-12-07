import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Express } from "express";
import type Database from "better-sqlite3";
import { loadConfig } from "../src/config.js";
import { createApp } from "../src/app.js";
import { openDatabase } from "../src/db/connection.js";
import { LocalStorageProvider } from "../src/storage/LocalStorageProvider.js";

export interface TestContext {
  app: Express;
  database: Database.Database;
  storageDirectory: string;
  close(): Promise<void>;
}

export async function createTestContext(
  maxFilesPerRun = 10,
): Promise<TestContext> {
  const storageDirectory = await mkdtemp(join(tmpdir(), "document-workbench-"));
  const config = loadConfig({
    DATABASE_PATH: ":memory:",
    LOCAL_STORAGE_DIR: storageDirectory,
    MAX_FILES_PER_RUN: String(maxFilesPerRun),
  });
  const database = openDatabase(":memory:");
  const storage = new LocalStorageProvider(storageDirectory);

  return {
    app: createApp(config, { database, storage }),
    database,
    storageDirectory,
    async close() {
      database.close();
      await rm(storageDirectory, { recursive: true, force: true });
    },
  };
}
