import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import type { DetectedType, DocumentStatus } from "@workbench/shared";

export interface DocumentRecord {
  id: string;
  runId: string;
  originalName: string;
  storageDriver: "s3" | "local";
  bucket: string | null;
  storageKey: string | null;
  mimeType: string | null;
  detectedType: DetectedType | null;
  sizeBytes: number;
  sha256: string | null;
  status: DocumentStatus;
  errorMessage: string | null;
  textLength: number | null;
  truncated: boolean;
  parsedText: string | null;
  createdAt: string;
}

interface DocumentRow extends Omit<
  DocumentRecord,
  | "runId"
  | "originalName"
  | "storageDriver"
  | "storageKey"
  | "mimeType"
  | "detectedType"
  | "sizeBytes"
  | "sha256"
  | "errorMessage"
  | "textLength"
  | "parsedText"
  | "createdAt"
  | "truncated"
> {
  run_id: string;
  original_name: string;
  storage_driver: "s3" | "local";
  bucket: string | null;
  storage_key: string | null;
  mime_type: string | null;
  detected_type: DetectedType | null;
  size_bytes: number;
  sha256: string | null;
  error_message: string | null;
  text_length: number | null;
  truncated: number;
  parsed_text: string | null;
  created_at: string;
}

function toDocumentRecord(row: DocumentRow): DocumentRecord {
  return {
    id: row.id,
    runId: row.run_id,
    originalName: row.original_name,
    storageDriver: row.storage_driver,
    bucket: row.bucket,
    storageKey: row.storage_key,
    mimeType: row.mime_type,
    detectedType: row.detected_type,
    sizeBytes: row.size_bytes,
    sha256: row.sha256,
    status: row.status,
    errorMessage: row.error_message,
    textLength: row.text_length,
    truncated: row.truncated === 1,
    parsedText: row.parsed_text,
    createdAt: row.created_at,
  };
}

export class DocumentRepository {
  constructor(private readonly database: Database.Database) {}

  create(
    input: Omit<DocumentRecord, "id" | "createdAt"> & { id?: string },
  ): DocumentRecord {
    const id = input.id ?? randomUUID();
    this.database
      .prepare(
        `INSERT INTO documents (
          id, run_id, original_name, storage_driver, bucket, storage_key, mime_type,
          detected_type, size_bytes, sha256, status, error_message, text_length, truncated, parsed_text
        ) VALUES (
          @id, @runId, @originalName, @storageDriver, @bucket, @storageKey, @mimeType,
          @detectedType, @sizeBytes, @sha256, @status, @errorMessage, @textLength, @truncated, @parsedText
        )`,
      )
      .run({ ...input, id, truncated: input.truncated ? 1 : 0 });
    const record = this.getById(id);
    if (!record) throw new Error("Created document could not be read back.");
    return record;
  }

  getById(id: string): DocumentRecord | null {
    const row = this.database
      .prepare("SELECT * FROM documents WHERE id = ?")
      .get(id) as DocumentRow | undefined;
    return row ? toDocumentRecord(row) : null;
  }

  listByRunId(runId: string): DocumentRecord[] {
    const rows = this.database
      .prepare(
        "SELECT * FROM documents WHERE run_id = ? ORDER BY created_at, id",
      )
      .all(runId) as DocumentRow[];
    return rows.map(toDocumentRecord);
  }

  update(
    id: string,
    update: Partial<
      Pick<
        DocumentRecord,
        "status" | "errorMessage" | "textLength" | "truncated" | "parsedText"
      >
    >,
  ): boolean {
    const columns: Record<keyof typeof update, string> = {
      status: "status",
      errorMessage: "error_message",
      textLength: "text_length",
      truncated: "truncated",
      parsedText: "parsed_text",
    };
    const entries = Object.entries(update) as Array<
      [keyof typeof update, string | number | boolean | null]
    >;
    if (entries.length === 0) return this.getById(id) !== null;
    const assignments = entries
      .map(([key]) => `${columns[key]} = ?`)
      .join(", ");
    const values = entries.map(([key, value]) =>
      key === "truncated" ? (value ? 1 : 0) : value,
    );
    const result = this.database
      .prepare(`UPDATE documents SET ${assignments} WHERE id = ?`)
      .run(...values, id);
    return result.changes > 0;
  }

  countByRunId(runId: string): number {
    const row = this.database
      .prepare("SELECT COUNT(*) AS count FROM documents WHERE run_id = ?")
      .get(runId) as { count: number };
    return row.count;
  }

  findByRunAndSha256(runId: string, sha256: string): DocumentRecord | null {
    const row = this.database
      .prepare(
        "SELECT * FROM documents WHERE run_id = ? AND sha256 = ? LIMIT 1",
      )
      .get(runId, sha256) as DocumentRow | undefined;
    return row ? toDocumentRecord(row) : null;
  }

  delete(id: string): boolean {
    return (
      this.database.prepare("DELETE FROM documents WHERE id = ?").run(id)
        .changes > 0
    );
  }
}
