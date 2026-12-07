import { describe, expect, it } from "vitest";
import type { DocumentRecord } from "../src/db/repositories/documentRepository.js";
import type { FieldRecord } from "../src/db/repositories/fieldRepository.js";
import { applyResultRules } from "../src/pipeline/resultRules.js";

const documentA: DocumentRecord = {
  id: "00000000-0000-4000-8000-000000000001",
  runId: "00000000-0000-4000-8000-000000000010",
  originalName: "application.txt",
  storageDriver: "local",
  bucket: null,
  storageKey: "runs/run-a/doc-a",
  mimeType: "text/plain",
  detectedType: "txt",
  sizeBytes: 10,
  sha256: null,
  status: "parsed",
  errorMessage: null,
  textLength: 10,
  truncated: false,
  parsedText: "Company Name: Alpha Ltd",
  createdAt: "2026-12-07T00:00:00.000Z",
};

const documentB: DocumentRecord = {
  ...documentA,
  id: "00000000-0000-4000-8000-000000000002",
  originalName: "licence.txt",
  storageKey: "runs/run-a/doc-b",
  parsedText: "Company Name: Beta Ltd",
};

const fieldA: FieldRecord = {
  id: "F-00000000-01",
  runId: documentA.runId,
  documentId: documentA.id,
  key: "company_name",
  label: "Company Name",
  value: "Alpha Ltd",
  category: "identity",
  evidence: "Company Name: Alpha Ltd",
  location: "lines 1-1",
  verified: false,
  origin: "llm_extracted",
};

const fieldB: FieldRecord = {
  ...fieldA,
  id: "F-00000000-02",
  documentId: documentB.id,
  value: "Beta Ltd",
  evidence: "Company Name: Beta Ltd",
  verified: true,
};

describe("applyResultRules", () => {
  it("drops a discrepancy with sources from fewer than two documents", () => {
    const applied = applyResultRules({
      documents: [documentA, documentB],
      fields: [fieldA, fieldB],
      output: {
        summary: "Values differ.",
        comparisonTable: [],
        findings: [
          {
            type: "discrepancy",
            kind: "extracted_fact",
            title: "Company differs",
            description: "Only one resolvable source.",
            severity: "medium",
            fieldIds: [fieldA.id, "unknown-field"],
          },
        ],
      },
    });

    expect(applied.result.findings).toHaveLength(0);
    expect(applied.warnings).toContain(
      "Ignored 1 unknown or mismatched field reference(s).",
    );
    expect(applied.warnings).toContain(
      "Dropped 1 finding(s) that did not meet source rules.",
    );
  });

  it("drops an extracted fact without resolved sources", () => {
    const applied = applyResultRules({
      documents: [documentA],
      fields: [],
      output: {
        summary: "There is a fact.",
        comparisonTable: [],
        findings: [
          {
            type: "key_value",
            kind: "extracted_fact",
            title: "Unreferenced claim",
            description: "No evidence.",
            severity: "info",
            fieldIds: [],
          },
        ],
      },
    });

    expect(applied.result.findings).toHaveLength(0);
    expect(applied.warnings).toContain(
      "Dropped 1 finding(s) that did not meet source rules.",
    );
  });

  it("marks a finding unverified when any cited source is unverified", () => {
    const applied = applyResultRules({
      documents: [documentA, documentB],
      fields: [fieldA, fieldB],
      output: {
        summary: "The cited value may need review.",
        comparisonTable: [],
        findings: [
          {
            type: "discrepancy",
            kind: "extracted_fact",
            title: "Company differs",
            description: "The names differ.",
            severity: "medium",
            fieldIds: [fieldA.id, fieldB.id],
          },
        ],
      },
    });

    expect(applied.result.findings[0]?.verification).toBe("unverified");
    expect(
      applied.result.findings[0]?.sources.map((source) => source.verified),
    ).toEqual([false, true]);
  });
});
