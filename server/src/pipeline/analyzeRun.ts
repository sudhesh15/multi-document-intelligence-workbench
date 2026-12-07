import type Database from "better-sqlite3";
import {
  LlmAnalysisOutput,
  type AnalysisResult,
  type ComparisonRow,
  type LlmComparisonRow,
} from "@workbench/shared";
import pLimit from "p-limit";
import { z, ZodError } from "zod";
import type { AppConfig } from "../config.js";
import {
  DocumentRepository,
  type DocumentRecord,
} from "../db/repositories/documentRepository.js";
import {
  FieldRepository,
  type FieldRecord,
} from "../db/repositories/fieldRepository.js";
import {
  FindingRepository,
  type ComparisonRowRecord,
  type FindingSourceRecord,
} from "../db/repositories/findingRepository.js";
import { RunRepository } from "../db/repositories/runRepository.js";
import { AppError, createAppError } from "../errors.js";
import type { LLMProvider, LlmDocumentInput } from "../llm/LLMProvider.js";
import { documentTypeFromName } from "../llm/fieldMapping.js";
import { getParser } from "../parsers/index.js";
import type { StorageProvider } from "../storage/StorageProvider.js";
import { extractDocument } from "./extractDocument.js";
import { applyResultRules } from "./resultRules.js";

const comparisonCellsSchema = z.array(
  z.object({
    documentId: z.string(),
    fieldId: z.string().nullable(),
    value: z.string().nullable(),
  }),
);

const fieldPriority = [
  "identity",
  "address",
  "licence",
  "date",
  "financial",
  "obligation",
  "other",
] as const;

function parseWarnings(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed = z.array(z.string()).safeParse(JSON.parse(value) as unknown);
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

function analysisFailure(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (error instanceof ZodError) {
    return createAppError(
      "LLM_OUTPUT_INVALID",
      "The analysis provider returned invalid structured output.",
    );
  }
  return createAppError(
    "INTERNAL_ERROR",
    "The analysis could not be completed.",
  );
}

export class AnalysisService {
  private readonly runs: RunRepository;
  private readonly documents: DocumentRepository;
  private readonly fields: FieldRepository;
  private readonly findings: FindingRepository;

  constructor(
    private readonly database: Database.Database,
    private readonly storage: StorageProvider,
    private readonly config: AppConfig,
    private readonly llm: LLMProvider,
  ) {
    this.runs = new RunRepository(database);
    this.documents = new DocumentRepository(database);
    this.fields = new FieldRepository(database);
    this.findings = new FindingRepository(database);
  }

  async analyze(runId: string, prompt: string): Promise<AnalysisResult> {
    const run = this.runs.getById(runId);
    if (!run)
      throw createAppError("RUN_NOT_FOUND", "The analysis run was not found.");

    const parsedDocuments = this.documents
      .listByRunId(runId)
      .filter(
        (document) =>
          document.status === "parsed" && document.detectedType !== null,
      );
    if (parsedDocuments.length === 0) {
      throw createAppError(
        "NO_PARSED_DOCUMENTS",
        "Upload at least one readable document before analyzing.",
      );
    }

    this.beginAnalysis(runId, prompt);
    try {
      const warnings: string[] = [];
      const documentTypes = new Map<string, string>();
      const limit = pLimit(this.config.LLM_CONCURRENCY);
      const extractionResults = await Promise.allSettled(
        parsedDocuments.map((document) =>
          limit(() => this.extractOneDocument(document)),
        ),
      );
      const successfulExtractions: Array<{
        document: DocumentRecord;
        fields: FieldRecord[];
        documentType: string;
      }> = [];
      let invalidOutputCount = 0;

      extractionResults.forEach((result, index) => {
        const document = parsedDocuments[index];
        if (!document) return;
        if (result.status === "rejected") {
          if (result.reason instanceof ZodError) invalidOutputCount += 1;
          warnings.push(
            `Could not extract fields from ${document.originalName}; the document was skipped.`,
          );
          return;
        }
        successfulExtractions.push({ document, ...result.value });
        documentTypes.set(document.id, result.value.documentType);
        if (document.truncated) {
          warnings.push(
            `${document.originalName} was truncated at ${document.textLength ?? "the configured character limit"} characters.`,
          );
        }
      });

      if (successfulExtractions.length === 0) {
        throw createAppError(
          invalidOutputCount > 0 ? "LLM_OUTPUT_INVALID" : "LLM_UNAVAILABLE",
          invalidOutputCount > 0
            ? "The analysis provider returned invalid structured output."
            : "The analysis provider could not extract fields from the documents.",
        );
      }

      const insertFields = this.database.transaction(
        (extractions: typeof successfulExtractions) => {
          for (const extraction of extractions) {
            for (const field of extraction.fields) this.fields.create(field);
          }
        },
      );
      insertFields(successfulExtractions);

      let allFields = this.fields.listByRunId(runId);
      if (allFields.length > this.config.MAX_FIELDS_FOR_PASS2) {
        const priorityIndex = new Map<string, number>(
          fieldPriority.map((category, index) => [category, index]),
        );
        allFields = allFields
          .map((field, index) => ({ field, index }))
          .sort(
            (left, right) =>
              (priorityIndex.get(left.field.category) ?? fieldPriority.length) -
                (priorityIndex.get(right.field.category) ??
                  fieldPriority.length) || left.index - right.index,
          )
          .slice(0, this.config.MAX_FIELDS_FOR_PASS2)
          .map(({ field }) => field);
        warnings.push(
          `Pass 2 was limited to ${this.config.MAX_FIELDS_FOR_PASS2} extracted fields.`,
        );
      }

      const fieldsByDocument = new Map<string, FieldRecord[]>();
      for (const field of allFields) {
        const current = fieldsByDocument.get(field.documentId) ?? [];
        current.push(field);
        fieldsByDocument.set(field.documentId, current);
      }

      const llmDocuments: LlmDocumentInput[] = parsedDocuments.map(
        (document) => ({
          documentId: document.id,
          documentName: document.originalName,
          documentType:
            documentTypes.get(document.id) ??
            documentTypeFromName(document.originalName),
          fields: (fieldsByDocument.get(document.id) ?? []).map((field) => ({
            fieldId: field.id,
            key: field.key,
            label: field.label,
            value: field.value,
            category: field.category,
          })),
        }),
      );

      let output;
      try {
        output = LlmAnalysisOutput.parse(
          await this.llm.analyze({ prompt, documents: llmDocuments }),
        );
      } catch (error: unknown) {
        if (error instanceof ZodError) {
          throw createAppError(
            "LLM_OUTPUT_INVALID",
            "The analysis provider returned invalid structured output.",
          );
        }
        if (error instanceof AppError) throw error;
        throw createAppError(
          "LLM_UNAVAILABLE",
          "The analysis provider is unavailable.",
        );
      }

      const applied = applyResultRules({
        output,
        documents: parsedDocuments,
        fields: allFields,
      });
      const result: AnalysisResult = {
        ...applied.result,
        warnings: [...warnings, ...applied.warnings],
        keyValues: this.keyValuesForRun(runId),
      };
      this.persistResult(runId, result);
      return result;
    } catch (error: unknown) {
      const failure = analysisFailure(error);
      this.runs.update(runId, {
        status: "failed",
        errorMessage: failure.message,
      });
      throw failure;
    }
  }

  getResult(runId: string): AnalysisResult | null {
    const run = this.runs.getById(runId);
    if (!run || !run.summary) return null;

    const parsedDocuments = this.documents
      .listByRunId(runId)
      .filter((document) => document.status === "parsed");
    const fieldsById = new Map(
      this.fields.listByRunId(runId).map((field) => [field.id, field]),
    );
    const comparisonTable: ComparisonRow[] = this.findings
      .listComparisonRowsByRunId(runId)
      .flatMap((row) => {
        let cells: LlmComparisonRow["cells"];
        try {
          cells = comparisonCellsSchema.parse(
            JSON.parse(row.cellsJson) as unknown,
          );
        } catch {
          return [];
        }
        const cellsByDocument = new Map(
          cells.map((cell) => [cell.documentId, cell]),
        );
        return [
          {
            attribute: row.attribute,
            status: row.status,
            cells: parsedDocuments.map((document) => {
              const cell = cellsByDocument.get(document.id);
              const field = cell?.fieldId
                ? fieldsById.get(cell.fieldId)
                : undefined;
              const source = field
                ? {
                    documentId: document.id,
                    documentName: document.originalName,
                    fieldId: field.id,
                    evidence: field.evidence,
                    location: field.location,
                    verified: field.verified,
                  }
                : null;
              return {
                documentId: document.id,
                documentName: document.originalName,
                value:
                  field && field.documentId === document.id
                    ? field.value
                    : null,
                source:
                  field && field.documentId === document.id ? source : null,
              };
            }),
          },
        ];
      });

    return {
      summary: run.summary,
      summaryKind: "ai_interpretation",
      comparisonTable,
      findings: this.findings.listByRunId(runId),
      warnings: parseWarnings(run.warningsJson),
      keyValues: this.keyValuesForRun(runId),
    };
  }

  private keyValuesForRun(runId: string) {
    const documentsById = new Map(
      this.documents
        .listByRunId(runId)
        .map((document) => [document.id, document]),
    );
    return this.fields.listByRunId(runId).flatMap((field) => {
      const document = documentsById.get(field.documentId);
      if (!document || document.status !== "parsed") return [];
      return [
        {
          documentId: document.id,
          documentName: document.originalName,
          fieldId: field.id,
          key: field.key,
          label: field.label,
          value: field.value,
          category: field.category,
          evidence: field.evidence,
          location: field.location,
          verified: field.verified,
          origin: field.origin,
        },
      ];
    });
  }

  private async extractOneDocument(document: DocumentRecord): Promise<{
    fields: FieldRecord[];
    documentType: string;
  }> {
    if (!document.storageKey || !document.detectedType) {
      throw createAppError(
        "UNREADABLE_DOCUMENT",
        "The stored document is incomplete.",
      );
    }
    const buffer = await this.storage.get(document.storageKey);
    const parsed = await getParser(document.detectedType).parse(buffer, {
      maxChars: this.config.MAX_CHARS_PER_DOCUMENT,
    });
    return extractDocument({
      document,
      parsed,
      llm: this.llm,
      chunkSizeChars: this.config.CHUNK_SIZE_CHARS,
      chunkOverlapChars: this.config.CHUNK_OVERLAP_CHARS,
    });
  }

  private beginAnalysis(runId: string, prompt: string): void {
    const begin = this.database.transaction(() => {
      this.findings.deleteByRunId(runId);
      this.findings.deleteComparisonRowsByRunId(runId);
      this.fields.deleteByRunId(runId);
      const updated = this.runs.update(runId, {
        prompt,
        status: "analyzing",
        summary: null,
        warningsJson: null,
        errorMessage: null,
        completedAt: null,
      });
      if (!updated)
        throw createAppError(
          "RUN_NOT_FOUND",
          "The analysis run was not found.",
        );
    });
    begin();
  }

  private persistResult(runId: string, result: AnalysisResult): void {
    const persist = this.database.transaction(() => {
      result.findings.forEach((finding, position) => {
        const sources: FindingSourceRecord[] = finding.sources.map(
          (source) => ({
            findingId: finding.id,
            documentId: source.documentId,
            fieldId: source.fieldId,
          }),
        );
        this.findings.create(
          {
            id: finding.id,
            runId,
            type: finding.type,
            kind: finding.kind,
            title: finding.title,
            description: finding.description,
            severity: finding.severity,
            verification: finding.verification,
            checkedDocumentsJson: finding.checkedDocuments
              ? JSON.stringify(finding.checkedDocuments)
              : null,
            position,
          },
          sources,
        );
      });

      result.comparisonTable.forEach((row, position) => {
        const cells = row.cells.map((cell) => ({
          documentId: cell.documentId,
          fieldId: cell.source?.fieldId ?? null,
          value: cell.value,
        }));
        const record: ComparisonRowRecord = {
          runId,
          attribute: row.attribute,
          status: row.status,
          cellsJson: JSON.stringify(cells),
          position,
        };
        this.findings.addComparisonRow(record);
      });

      const updated = this.runs.update(runId, {
        status: "completed",
        summary: result.summary,
        warningsJson: JSON.stringify(result.warnings),
        llmProvider: this.llm.name,
        model: this.llm.model,
        errorMessage: null,
        completedAt: new Date().toISOString(),
      });
      if (!updated)
        throw new Error("Completed analysis run could not be updated.");
    });
    persist();
  }
}
