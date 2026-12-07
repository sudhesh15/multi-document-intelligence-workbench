import type Database from "better-sqlite3";
import type { FieldCategory } from "@workbench/shared";

export interface FieldRecord {
  id: string;
  runId: string;
  documentId: string;
  key: string;
  label: string;
  value: string;
  category: FieldCategory;
  evidence: string;
  location: string | null;
  verified: boolean;
  origin: "llm_extracted" | "parser_computed";
}

interface FieldRow extends Omit<
  FieldRecord,
  "runId" | "documentId" | "location" | "verified" | "origin"
> {
  run_id: string;
  document_id: string;
  location: string | null;
  verified: number;
  origin: "llm_extracted" | "parser_computed";
}

function toFieldRecord(row: FieldRow): FieldRecord {
  return {
    id: row.id,
    runId: row.run_id,
    documentId: row.document_id,
    key: row.key,
    label: row.label,
    value: row.value,
    category: row.category,
    evidence: row.evidence,
    location: row.location,
    verified: row.verified === 1,
    origin: row.origin,
  };
}

export class FieldRepository {
  constructor(private readonly database: Database.Database) {}

  create(input: FieldRecord): void {
    this.database
      .prepare(
        `INSERT INTO extracted_fields (
          id, run_id, document_id, key, label, value, category, evidence, location, verified, origin
        ) VALUES (
          @id, @runId, @documentId, @key, @label, @value, @category, @evidence, @location, @verified, @origin
        )`,
      )
      .run({ ...input, verified: input.verified ? 1 : 0 });
  }

  listByRunId(runId: string): FieldRecord[] {
    const rows = this.database
      .prepare("SELECT * FROM extracted_fields WHERE run_id = ? ORDER BY rowid")
      .all(runId) as FieldRow[];
    return rows.map(toFieldRecord);
  }

  listByDocumentId(documentId: string): FieldRecord[] {
    const rows = this.database
      .prepare(
        "SELECT * FROM extracted_fields WHERE document_id = ? ORDER BY rowid",
      )
      .all(documentId) as FieldRow[];
    return rows.map(toFieldRecord);
  }

  deleteByRunId(runId: string): number {
    return this.database
      .prepare("DELETE FROM extracted_fields WHERE run_id = ?")
      .run(runId).changes;
  }
}
