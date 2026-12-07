import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { AppError } from "../errors.js";
import type { StorageProvider } from "./StorageProvider.js";

export interface S3StorageOptions {
  bucket: string;
  region: string;
}

export class S3StorageProvider implements StorageProvider {
  readonly driver = "s3" as const;
  private readonly client: S3Client;

  constructor(private readonly options: S3StorageOptions) {
    this.client = new S3Client({ region: options.region });
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.options.bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          ServerSideEncryption: "AES256",
        }),
      );
    } catch {
      throw new AppError("STORAGE_ERROR", "Could not store the file.", 502);
    }
  }

  async get(key: string): Promise<Buffer> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({ Bucket: this.options.bucket, Key: key }),
      );
      if (!response.Body) {
        throw new AppError(
          "STORAGE_ERROR",
          "The stored file had no content.",
          502,
        );
      }
      return Buffer.from(await response.Body.transformToByteArray());
    } catch (error: unknown) {
      if (error instanceof AppError) throw error;
      throw new AppError("STORAGE_ERROR", "Could not retrieve the file.", 502);
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({ Bucket: this.options.bucket, Key: key }),
      );
    } catch {
      throw new AppError("STORAGE_ERROR", "Could not delete the file.", 502);
    }
  }
}
