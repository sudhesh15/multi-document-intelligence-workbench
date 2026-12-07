import {
  LlmAnalysisOutput,
  LlmExtractionOutput,
  type LlmAnalysisOutput as LlmAnalysisOutputType,
  type LlmExtractionOutput as LlmExtractionOutputType,
} from "@workbench/shared";
import {
  categoryForKey,
  documentTypeFromName,
  keyFromLabel,
} from "./fieldMapping.js";
import type { LLMProvider, LlmDocumentField } from "./LLMProvider.js";

function normalizeValue(value: string): string {
  return value
    .toLowerCase()
    .replace(/[.,;:()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function makeField(
  label: string,
  value: string,
  evidence: string,
  location?: string,
) {
  const key = keyFromLabel(label);
  return {
    key,
    label: label.trim(),
    value: value.trim(),
    category: categoryForKey(key),
    evidence: evidence.trim(),
    ...(location ? { location } : {}),
  };
}

function fieldsForComparableKey(
  document: LlmProviderAnalyzeDocument,
  key: string,
): LlmDocumentField[] {
  const exact = document.fields.filter((field) => field.key === key);
  if (
    key === "annual_revenue" &&
    document.documentType.toLowerCase().includes("bank")
  ) {
    return [
      ...exact,
      ...document.fields.filter((field) => field.key === "total_credits"),
    ];
  }
  return exact;
}

type LlmProviderAnalyzeDocument = Parameters<
  LLMProvider["analyze"]
>[0]["documents"][number];

export class MockProvider implements LLMProvider {
  readonly name = "mock";
  readonly model = "deterministic-mock";

  async extractFields(input: {
    documentId: string;
    documentName: string;
    chunk: { labels: string[]; text: string };
  }): Promise<LlmExtractionOutputType> {
    const fields = [];
    const linePattern = /^\s*([^:\n]{1,100}):\s*(.{1,500})\s*$/gm;
    for (const match of input.chunk.text.matchAll(linePattern)) {
      const evidence = match[0].trim();
      fields.push(
        makeField(
          match[1] ?? "",
          match[2] ?? "",
          evidence,
          input.chunk.labels[0],
        ),
      );
    }

    const accountHolderMatch = input.chunk.text.match(
      /Account holder:\s*([^\n|]+)/i,
    );
    if (accountHolderMatch?.[1]) {
      const evidence = accountHolderMatch[0].trim();
      fields.push(
        makeField(
          "Company Name",
          accountHolderMatch[1],
          evidence,
          input.chunk.labels[0],
        ),
      );
    }

    return LlmExtractionOutput.parse({
      documentType: documentTypeFromName(input.documentName),
      fields,
    });
  }

  async analyze(input: {
    prompt: string;
    documents: Parameters<LLMProvider["analyze"]>[0]["documents"];
  }): Promise<LlmAnalysisOutputType> {
    const documents = input.documents;
    const keys = new Set(
      documents.flatMap((document) =>
        document.fields.map((field) => field.key),
      ),
    );
    const comparisonTable: LlmAnalysisOutputType["comparisonTable"] = [];
    const findings: LlmAnalysisOutputType["findings"] = [];
    let discrepancyCount = 0;

    for (const key of keys) {
      const perDocument = documents.map((document) => ({
        document,
        fields: fieldsForComparableKey(document, key),
      }));
      const present = perDocument.filter(({ fields }) => fields.length > 0);
      if (present.length === 0) continue;

      if (present.length >= 2) {
        const selectedFields = present.map(({ fields }) => fields[0]!);
        const distinctValues = new Set(
          selectedFields.map((field) => normalizeValue(field.value)),
        );
        const hasDiscrepancy = distinctValues.size > 1;
        const attribute =
          key === "annual_revenue"
            ? "Annual Revenue"
            : (selectedFields[0]?.label ?? key.replace(/_/g, " "));
        comparisonTable.push({
          attribute,
          status: hasDiscrepancy
            ? "inconsistent"
            : present.length < documents.length
              ? "partial"
              : "consistent",
          cells: perDocument.map(({ document, fields }) => {
            const field = fields[0];
            return {
              documentId: document.documentId,
              fieldId: field?.fieldId ?? null,
              value: field?.value ?? null,
            };
          }),
        });

        if (hasDiscrepancy) {
          discrepancyCount += 1;
          findings.push({
            type: "discrepancy",
            kind: "extracted_fact",
            title: `${attribute} differs across documents`,
            description: present
              .map(
                ({ document, fields }) =>
                  `${document.documentName}: ${fields[0]?.value ?? ""}`,
              )
              .join("; "),
            severity:
              key === "licence_expiry_date" || key === "registered_address"
                ? "high"
                : "medium",
            fieldIds: selectedFields.map((field) => field.fieldId),
          });
        }
      }

      if (present.length < documents.length) {
        const missingDocuments = perDocument.filter(
          ({ fields }) => fields.length === 0,
        );
        findings.push({
          type: "missing_information",
          kind: "ai_interpretation",
          title: `${present[0]?.fields[0]?.label ?? key} is not present in every document`,
          description: `${key.replace(/_/g, " ")} was not found in: ${missingDocuments.map(({ document }) => document.documentName).join(", ")}.`,
          severity: "info",
          fieldIds: [],
          checkedDocumentIds: documents.map((document) => document.documentId),
        });
      }
    }

    const summary =
      discrepancyCount === 0
        ? `Compared ${documents.length} document${documents.length === 1 ? "" : "s"}; no differing extracted values were found.`
        : `Compared ${documents.length} documents and found ${discrepancyCount} differing attribute${discrepancyCount === 1 ? "" : "s"}. Review the comparison and source evidence for details.`;

    return LlmAnalysisOutput.parse({ summary, comparisonTable, findings });
  }
}
