import type Database from "better-sqlite3";
import type {
  Finding,
  FindingKind,
  FindingType,
  Severity,
  Source,
  Verification,
} from "@workbench/shared";
import { z } from "zod";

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

  listByRunId(runId: string): Finding[] {
    const findingRows = this.database
      .prepare("SELECT * FROM findings WHERE run_id = ? ORDER BY position")
      .all(runId) as Array<{
      id: string;
      type: FindingType;
      kind: FindingKind;
      title: string;
      description: string;
      severity: Severity;
      verification: Verification;
      checked_documents_json: string | null;
    }>;
    const sourceRows = this.database
      .prepare(
        `SELECT fs.finding_id, d.id AS document_id, d.original_name, ef.id AS field_id,
                ef.evidence, ef.location, ef.verified
         FROM finding_sources fs
         JOIN findings f ON f.id = fs.finding_id
         JOIN documents d ON d.id = fs.document_id
         JOIN extracted_fields ef ON ef.id = fs.field_id
         WHERE f.run_id = ?
         ORDER BY fs.id`,
      )
      .all(runId) as Array<{
      finding_id: string;
      document_id: string;
      original_name: string;
      field_id: string;
      evidence: string;
      location: string | null;
      verified: number;
    }>;
    const sourcesByFinding = new Map<string, Source[]>();
    for (const row of sourceRows) {
      const sources = sourcesByFinding.get(row.finding_id) ?? [];
      sources.push({
        documentId: row.document_id,
        documentName: row.original_name,
        fieldId: row.field_id,
        evidence: row.evidence,
        location: row.location,
        verified: row.verified === 1,
      });
      sourcesByFinding.set(row.finding_id, sources);
    }

    const checkedDocumentsSchema = z.array(
      z.object({ id: z.string().uuid(), name: z.string() }),
    );
    return findingRows.map((row) => {
      const checkedDocuments = row.checked_documents_json
        ? checkedDocumentsSchema.safeParse(
            JSON.parse(row.checked_documents_json) as unknown,
          )
        : null;
      return {
        id: row.id,
        type: row.type,
        kind: row.kind,
        title: row.title,
        description: row.description,
        severity: row.severity,
        sources: sourcesByFinding.get(row.id) ?? [],
        ...(checkedDocuments?.success
          ? { checkedDocuments: checkedDocuments.data }
          : {}),
        verification: row.verification,
      };
    });
  }

  listComparisonRowsByRunId(runId: string): ComparisonRowRecord[] {
    return this.database
      .prepare(
        "SELECT run_id AS runId, attribute, status, cells_json AS cellsJson, position FROM comparison_rows WHERE run_id = ? ORDER BY position",
      )
      .all(runId) as ComparisonRowRecord[];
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
