import { LlmExtractionOutput, type LlmExtractedField } from "@workbench/shared";
import type { DocumentRecord } from "../db/repositories/documentRepository.js";
import type { FieldRecord } from "../db/repositories/fieldRepository.js";
import type { LLMProvider } from "../llm/LLMProvider.js";
import { categoryForKey, keyFromLabel } from "../llm/fieldMapping.js";
import { chunkSegments } from "../parsers/chunker.js";
import type { ParsedDocument } from "../parsers/Parser.js";
import { verifyEvidence } from "./verifyEvidence.js";

export interface ExtractDocumentResult {
  fields: FieldRecord[];
  documentType: string;
}

function normalizedFieldValue(value: string): string {
  return value.toLowerCase().replace(/\s+/g, " ").trim();
}

function toFieldRecord(
  field: LlmExtractedField,
  document: DocumentRecord,
  fieldId: string,
  documentText: string,
): FieldRecord {
  return {
    id: fieldId,
    runId: document.runId,
    documentId: document.id,
    key: field.key,
    label: field.label,
    value: field.value,
    category: field.category,
    evidence: field.evidence,
    location: field.location ?? null,
    verified: verifyEvidence(field.evidence, documentText),
    origin: "llm_extracted",
  };
}

export async function extractDocument(input: {
  document: DocumentRecord;
  parsed: ParsedDocument;
  llm: LLMProvider;
  chunkSizeChars: number;
  chunkOverlapChars: number;
}): Promise<ExtractDocumentResult> {
  const documentText = input.parsed.segments
    .map((segment) => segment.text)
    .join("\n");
  const documentSegments = input.parsed.segments.filter(
    (segment) => segment.origin === "document",
  );
  const chunks = chunkSegments(documentSegments, {
    maxChars: input.chunkSizeChars,
    overlapChars: input.chunkOverlapChars,
  });
  const llmFields: LlmExtractedField[] = [];
  let documentType = input.document.detectedType ?? "document";

  for (const chunk of chunks) {
    const output = LlmExtractionOutput.parse(
      await input.llm.extractFields({
        documentId: input.document.id,
        documentName: input.document.originalName,
        chunk,
      }),
    );
    documentType = output.documentType || documentType;
    for (const field of output.fields) llmFields.push(field);
  }

  const uniqueFields: LlmExtractedField[] = [];
  const seenFields = new Set<string>();
  for (const field of llmFields) {
    const identity = `${field.key.toLowerCase()}\u0000${normalizedFieldValue(field.value)}`;
    if (seenFields.has(identity)) continue;
    seenFields.add(identity);
    uniqueFields.push(field);
  }

  const fields = uniqueFields.map((field, index) =>
    toFieldRecord(
      field,
      input.document,
      `F-${input.document.id.slice(0, 8)}-${String(index + 1).padStart(2, "0")}`,
      documentText,
    ),
  );

  for (const segment of input.parsed.segments.filter(
    (item) => item.origin === "parser_computed",
  )) {
    for (const line of segment.text.split(/\r?\n/)) {
      const match = line.match(/^\s*([^:]+):\s*(.+?)\s*$/);
      if (!match?.[1] || !match[2]) continue;
      const key = keyFromLabel(match[1]);
      fields.push({
        id: `F-${input.document.id.slice(0, 8)}-${String(fields.length + 1).padStart(2, "0")}`,
        runId: input.document.runId,
        documentId: input.document.id,
        key,
        label: match[1].trim(),
        value: match[2].trim(),
        category: categoryForKey(key),
        evidence: line.trim(),
        location: segment.label,
        verified: true,
        origin: "parser_computed",
      });
    }
  }

  return { fields, documentType };
}
