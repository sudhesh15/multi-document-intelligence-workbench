import type { AppConfig } from "../config.js";
import { AppError } from "../errors.js";
import { LocalStorageProvider } from "./LocalStorageProvider.js";
import { S3StorageProvider } from "./S3StorageProvider.js";
import type { StorageProvider } from "./StorageProvider.js";

export type { StorageProvider } from "./StorageProvider.js";
export { LocalStorageProvider } from "./LocalStorageProvider.js";
export { S3StorageProvider } from "./S3StorageProvider.js";

export function createStorageProvider(config: AppConfig): StorageProvider {
  if (config.STORAGE_DRIVER === "local") {
    return new LocalStorageProvider(config.LOCAL_STORAGE_DIR);
  }

  if (!config.S3_BUCKET) {
    throw new AppError(
      "STORAGE_ERROR",
      "S3_BUCKET is required when STORAGE_DRIVER=s3.",
      502,
    );
  }

  return new S3StorageProvider({
    bucket: config.S3_BUCKET,
    region: config.AWS_REGION,
  });
}
