import { randomUUID } from "node:crypto";
import type {
  AnalysisResult,
  Finding,
  LlmAnalysisOutput,
  Source,
} from "@workbench/shared";
import type { DocumentRecord } from "../db/repositories/documentRepository.js";
import type { FieldRecord } from "../db/repositories/fieldRepository.js";

export interface AppliedResultRules {
  result: AnalysisResult;
  warnings: string[];
}

function sourceForField(
  field: FieldRecord,
  documentsById: Map<string, DocumentRecord>,
): Source | null {
  const document = documentsById.get(field.documentId);
  if (!document) return null;
  return {
    documentId: document.id,
    documentName: document.originalName,
    fieldId: field.id,
    evidence: field.evidence,
    location: field.location,
    verified: field.verified,
  };
}

export function applyResultRules(input: {
  output: LlmAnalysisOutput;
  documents: DocumentRecord[];
  fields: FieldRecord[];
}): AppliedResultRules {
  const warnings: string[] = [];
  const documentsById = new Map(
    input.documents.map((document) => [document.id, document]),
  );
  const fieldsById = new Map(input.fields.map((field) => [field.id, field]));
  let unknownFieldCount = 0;
  let unknownDocumentCount = 0;
  let droppedFindingCount = 0;

  const findings: Finding[] = [];
  for (const candidate of input.output.findings) {
    const seenIds = new Set<string>();
    const sources: Source[] = [];
    for (const fieldId of candidate.fieldIds) {
      if (seenIds.has(fieldId)) continue;
      seenIds.add(fieldId);
      const field = fieldsById.get(fieldId);
      if (!field) {
        unknownFieldCount += 1;
        continue;
      }
      const source = sourceForField(field, documentsById);
      if (!source) {
        unknownFieldCount += 1;
        continue;
      }
      sources.push(source);
    }

    if (candidate.kind === "extracted_fact" && sources.length === 0) {
      droppedFindingCount += 1;
      continue;
    }
    if (
      candidate.type === "discrepancy" &&
      new Set(sources.map((source) => source.documentId)).size < 2
    ) {
      droppedFindingCount += 1;
      continue;
    }

    let checkedDocuments: Finding["checkedDocuments"];
    if (candidate.type === "missing_information") {
      const checkedIds =
        candidate.checkedDocumentIds ??
        input.documents.map((document) => document.id);
      const resolved = checkedIds.flatMap((id) => {
        const document = documentsById.get(id);
        if (!document) {
          unknownDocumentCount += 1;
          return [];
        }
        return [{ id: document.id, name: document.originalName }];
      });
      const checked =
        resolved.length > 0
          ? resolved
          : input.documents.map((document) => ({
              id: document.id,
              name: document.originalName,
            }));
      checkedDocuments = checked;
    }

    const verification =
      sources.length === 0
        ? "not_applicable"
        : sources.every((source) => source.verified)
          ? "verified"
          : "unverified";
    findings.push({
      id: randomUUID(),
      type: candidate.type,
      kind: candidate.kind,
      title: candidate.title,
      description: candidate.description,
      severity: candidate.severity,
      sources,
      ...(checkedDocuments ? { checkedDocuments } : {}),
      verification,
    });
  }

  const comparisonTable = input.output.comparisonTable.map((row) => {
    const cellsByDocument = new Map<string, (typeof row.cells)[number]>();
    for (const cell of row.cells) {
      if (!documentsById.has(cell.documentId)) {
        unknownDocumentCount += 1;
        continue;
      }
      if (cellsByDocument.has(cell.documentId)) unknownDocumentCount += 1;
      cellsByDocument.set(cell.documentId, cell);
    }

    return {
      attribute: row.attribute,
      status: row.status,
      cells: input.documents.map((document) => {
        const cell = cellsByDocument.get(document.id);
        if (!cell || !cell.fieldId) {
          return {
            documentId: document.id,
            documentName: document.originalName,
            value: null,
            source: null,
          };
        }
        const field = fieldsById.get(cell.fieldId);
        if (!field || field.documentId !== document.id) {
          unknownFieldCount += 1;
          return {
            documentId: document.id,
            documentName: document.originalName,
            value: null,
            source: null,
          };
        }
        return {
          documentId: document.id,
          documentName: document.originalName,
          value: field.value,
          source: sourceForField(field, documentsById),
        };
      }),
    };
  });

  if (unknownFieldCount > 0) {
    warnings.push(
      `Ignored ${unknownFieldCount} unknown or mismatched field reference(s).`,
    );
  }
  if (unknownDocumentCount > 0) {
    warnings.push(
      `Ignored ${unknownDocumentCount} unknown or duplicate document reference(s).`,
    );
  }
  if (droppedFindingCount > 0) {
    warnings.push(
      `Dropped ${droppedFindingCount} finding(s) that did not meet source rules.`,
    );
  }

  const result: AnalysisResult = {
    summary: input.output.summary,
    summaryKind: "ai_interpretation",
    comparisonTable,
    findings,
    warnings,
  };
  return { result, warnings };
}
