import type Database from "better-sqlite3";
import type {
  FindingKind,
  FindingType,
  Severity,
  Verification,
} from "@workbench/shared";

export interface FindingRecord {
  id: string;
  runId: string;
  type: FindingType;
  kind: FindingKind;
  title: string;
  description: string;
  severity: Severity;
  verification: Verification;
  checkedDocumentsJson: string | null;
  position: number;
}

export interface FindingSourceRecord {
  findingId: string;
  documentId: string;
  fieldId: string;
}

export interface ComparisonRowRecord {
  runId: string;
  attribute: string;
  status: "consistent" | "inconsistent" | "partial";
  cellsJson: string;
  position: number;
}

export class FindingRepository {
  constructor(private readonly database: Database.Database) {}

  create(finding: FindingRecord, sources: FindingSourceRecord[] = []): void {
    const insertFinding = this.database.prepare(
      `INSERT INTO findings (
        id, run_id, type, kind, title, description, severity, verification,
        checked_documents_json, position
      ) VALUES (
        @id, @runId, @type, @kind, @title, @description, @severity, @verification,
        @checkedDocumentsJson, @position
      )`,
    );
    const insertSource = this.database.prepare(
      "INSERT INTO finding_sources (finding_id, document_id, field_id) VALUES (@findingId, @documentId, @fieldId)",
    );
    const insertAll = this.database.transaction(() => {
      insertFinding.run(finding);
      for (const source of sources) insertSource.run(source);
    });
    insertAll();
  }

  addComparisonRow(row: ComparisonRowRecord): void {
    this.database
      .prepare(
        `INSERT INTO comparison_rows (run_id, attribute, status, cells_json, position)
         VALUES (@runId, @attribute, @status, @cellsJson, @position)`,
      )
      .run(row);
  }

  deleteByRunId(runId: string): number {
    return this.database
      .prepare("DELETE FROM findings WHERE run_id = ?")
      .run(runId).changes;
  }

  deleteComparisonRowsByRunId(runId: string): number {
    return this.database
      .prepare("DELETE FROM comparison_rows WHERE run_id = ?")
      .run(runId).changes;
  }
}
