import { z } from "zod";

// ---------- enums ----------
export const DocumentStatus = z.enum([
  "uploaded",
  "parsed",
  "failed",
  "unsupported",
]);
export const DetectedType = z.enum(["pdf", "txt", "csv"]);
export const FindingKind = z.enum(["extracted_fact", "ai_interpretation"]);
export const FindingType = z.enum([
  "key_value",
  "discrepancy",
  "missing_information",
  "summary_point",
]);
export const Severity = z.enum(["info", "low", "medium", "high"]);
export const FieldCategory = z.enum([
  "identity",
  "address",
  "date",
  "financial",
  "licence",
  "obligation",
  "other",
]);
export const Verification = z.enum([
  "verified",
  "unverified",
  "not_applicable",
]);
export const ErrorCode = z.enum([
  "VALIDATION_ERROR",
  "RUN_NOT_FOUND",
  "DOCUMENT_NOT_FOUND",
  "TOO_MANY_FILES",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_TYPE",
  "EMPTY_FILE",
  "UNREADABLE_DOCUMENT",
  "NO_PARSED_DOCUMENTS",
  "PROMPT_INVALID",
  "LLM_OUTPUT_INVALID",
  "LLM_UNAVAILABLE",
  "STORAGE_ERROR",
  "INTERNAL_ERROR",
]);

// ---------- Pass 1 (LLM-facing) ----------
export const LlmExtractedField = z.object({
  key: z.string().min(1).max(60),
  label: z.string().min(1).max(100),
  value: z.string().min(1).max(500),
  category: FieldCategory,
  evidence: z.string().min(1).max(500),
  location: z.string().max(60).optional(),
});
export const LlmExtractionOutput = z.object({
  documentType: z.string().max(80),
  fields: z.array(LlmExtractedField).max(200),
});

// ---------- Pass 2 (LLM-facing) ----------
export const LlmFinding = z.object({
  type: FindingType,
  kind: FindingKind,
  title: z.string().min(1).max(120),
  description: z.string().min(1).max(1000),
  severity: Severity.default("info"),
  fieldIds: z.array(z.string()),
  checkedDocumentIds: z.array(z.string()).optional(),
});
export const LlmComparisonRow = z.object({
  attribute: z.string().min(1).max(100),
  status: z.enum(["consistent", "inconsistent", "partial"]),
  cells: z.array(
    z.object({
      documentId: z.string(),
      fieldId: z.string().nullable(),
      value: z.string().nullable(),
    }),
  ),
});
export const LlmAnalysisOutput = z.object({
  summary: z.string().min(1).max(3000),
  comparisonTable: z.array(LlmComparisonRow).max(60),
  findings: z.array(LlmFinding).max(80),
});

// ---------- API-facing ----------
export const DocumentDto = z.object({
  id: z.string().uuid(),
  originalName: z.string(),
  detectedType: DetectedType.nullable(),
  sizeBytes: z.number().int(),
  status: DocumentStatus,
  errorMessage: z.string().nullable(),
  textLength: z.number().int().nullable(),
  truncated: z.boolean(),
  createdAt: z.string(),
});

export const Source = z.object({
  documentId: z.string().uuid(),
  documentName: z.string(),
  fieldId: z.string(),
  evidence: z.string(),
  location: z.string().nullable(),
  verified: z.boolean(),
});

export const Finding = z.object({
  id: z.string(),
  type: FindingType,
  kind: FindingKind,
  title: z.string(),
  description: z.string(),
  severity: Severity,
  sources: z.array(Source),
  checkedDocuments: z
    .array(z.object({ id: z.string().uuid(), name: z.string() }))
    .optional(),
  verification: Verification,
});

export const ComparisonRow = z.object({
  attribute: z.string(),
  status: z.enum(["consistent", "inconsistent", "partial"]),
  cells: z.array(
    z.object({
      documentId: z.string().uuid(),
      documentName: z.string(),
      value: z.string().nullable(),
      source: Source.nullable(),
    }),
  ),
});

export const ExtractedFieldView = z.object({
  documentId: z.string().uuid(),
  documentName: z.string(),
  fieldId: z.string(),
  key: z.string(),
  label: z.string(),
  value: z.string(),
  category: FieldCategory,
  evidence: z.string(),
  location: z.string().nullable(),
  verified: z.boolean(),
  origin: z.enum(["llm_extracted", "parser_computed"]),
});

export const AnalysisResult = z.object({
  summary: z.string(),
  summaryKind: z.literal("ai_interpretation"),
  comparisonTable: z.array(ComparisonRow),
  findings: z.array(Finding),
  warnings: z.array(z.string()),
  keyValues: z.array(ExtractedFieldView).optional(),
});

export const RunDto = z.object({
  id: z.string().uuid(),
  prompt: z.string().nullable(),
  status: z.enum(["created", "analyzing", "completed", "failed"]),
  errorMessage: z.string().nullable(),
  llmProvider: z.string().nullable(),
  model: z.string().nullable(),
  documents: z.array(DocumentDto),
  result: AnalysisResult.nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
});

export const AnalyzeRequest = z.object({
  prompt: z.string().trim().min(5).max(2000),
});

export const UploadItemResult = z.object({
  fileName: z.string(),
  ok: z.boolean(),
  document: DocumentDto.nullable(),
  error: z.object({ code: ErrorCode, message: z.string() }).nullable(),
});

export const ApiError = z.object({
  error: z.object({
    code: ErrorCode,
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

// ---------- inferred types ----------
export type DocumentStatus = z.infer<typeof DocumentStatus>;
export type DetectedType = z.infer<typeof DetectedType>;
export type FindingKind = z.infer<typeof FindingKind>;
export type FindingType = z.infer<typeof FindingType>;
export type Severity = z.infer<typeof Severity>;
export type FieldCategory = z.infer<typeof FieldCategory>;
export type Verification = z.infer<typeof Verification>;
export type ErrorCode = z.infer<typeof ErrorCode>;
export type LlmExtractedField = z.infer<typeof LlmExtractedField>;
export type LlmExtractionOutput = z.infer<typeof LlmExtractionOutput>;
export type LlmFinding = z.infer<typeof LlmFinding>;
export type LlmComparisonRow = z.infer<typeof LlmComparisonRow>;
export type LlmAnalysisOutput = z.infer<typeof LlmAnalysisOutput>;
export type DocumentDto = z.infer<typeof DocumentDto>;
export type Source = z.infer<typeof Source>;
export type Finding = z.infer<typeof Finding>;
export type ComparisonRow = z.infer<typeof ComparisonRow>;
export type ExtractedFieldView = z.infer<typeof ExtractedFieldView>;
export type AnalysisResult = z.infer<typeof AnalysisResult>;
export type RunDto = z.infer<typeof RunDto>;
export type AnalyzeRequest = z.infer<typeof AnalyzeRequest>;
export type UploadItemResult = z.infer<typeof UploadItemResult>;
export type ApiError = z.infer<typeof ApiError>;
