import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import type { RunDto, UploadItemResult } from "@workbench/shared";
import { createTestContext, type TestContext } from "./testContext.js";

describe("two-pass analysis pipeline", () => {
  let context: TestContext | undefined;

  afterEach(async () => {
    await context?.close();
    context = undefined;
  });

  it("finds planted differences and persists source-linked results", async () => {
    context = await createTestContext();
    const runResponse = await request(context.app)
      .post("/api/runs")
      .expect(201);
    const runId = (runResponse.body as RunDto).id;

    const uploadResponse = await request(context.app)
      .post(`/api/runs/${runId}/documents`)
      .attach(
        "files",
        Buffer.from(
          [
            "Application Form",
            "Company Name: Brightwave Logistics Pvt Ltd",
            "Registered Address: 14 MG Road, Bengaluru 560001",
            "Licence Number: TL-2019-04821",
            "Licence Expiry Date: 2027-03-31",
            "Incorporation Date: 2019-03-12",
            "Director Name: Ananya Rao",
            "GST Number: 29ABCDE1234F1Z5",
            "Annual Revenue: INR 48,000,000 (FY 2024-25)",
          ].join("\n"),
        ),
        { filename: "application_form.txt", contentType: "text/plain" },
      )
      .attach(
        "files",
        Buffer.from(
          [
            "Licence Certificate",
            "Company Name: Brightwave Logistic Private Limited",
            "Registered Address: 41 Residency Road, Bengaluru 560025",
            "Licence Number: TL-2019-04821",
            "Licence Expiry Date: 2025-06-30",
            "Incorporation Date: 2019-03-12",
          ].join("\n"),
        ),
        { filename: "licence_certificate.txt", contentType: "text/plain" },
      )
      .attach(
        "files",
        Buffer.from(
          [
            "Financial Summary",
            "Company Name: Brightwave Logistics Pvt Ltd",
            "Annual Revenue: INR 42,500,000 (FY 2024-25)",
          ].join("\n"),
        ),
        { filename: "financial_summary.txt", contentType: "text/plain" },
      )
      .attach(
        "files",
        Buffer.from(
          [
            "date,description,debit,credit,balance",
            "2024-04-01,Account holder: Brightwave Logistics Pvt Ltd,0,18250000,18250000",
            "2024-05-01,Customer settlement,0,18250000,36500000",
          ].join("\n"),
        ),
        { filename: "bank_statement.csv", contentType: "text/csv" },
      )
      .expect(200);
    const uploaded = (uploadResponse.body as { results: UploadItemResult[] })
      .results;
    expect(uploaded.every((item) => item.ok)).toBe(true);

    const analyzeResponse = await request(context.app)
      .post(`/api/runs/${runId}/analyze`)
      .send({ prompt: "Identify inconsistencies across supporting documents." })
      .expect(200);
    const run = analyzeResponse.body as RunDto;
    const result = run.result;
    expect(result).not.toBeNull();
    expect(run.status).toBe("completed");

    const discrepancyFindings = result!.findings.filter(
      (finding) => finding.type === "discrepancy",
    );
    for (const expectedAttribute of [
      "Company Name",
      "Registered Address",
      "Licence Expiry Date",
      "Annual Revenue",
    ]) {
      const finding = discrepancyFindings.find((item) =>
        item.title.toLowerCase().includes(expectedAttribute.toLowerCase()),
      );
      expect(
        finding,
        `expected discrepancy for ${expectedAttribute}`,
      ).toBeDefined();
      expect(
        new Set(finding?.sources.map((source) => source.documentId)).size,
      ).toBeGreaterThanOrEqual(2);
    }

    expect(
      discrepancyFindings.every(
        (finding) =>
          new Set(finding.sources.map((source) => source.documentId)).size >= 2,
      ),
    ).toBe(true);
    expect(
      result!.findings
        .filter((finding) => finding.kind === "extracted_fact")
        .every((finding) => finding.sources.length > 0),
    ).toBe(true);
    expect(
      result!.comparisonTable.every(
        (row) => row.cells.length === run.documents.length,
      ),
    ).toBe(true);
    expect(
      result!.findings.some(
        (finding) =>
          finding.type === "missing_information" &&
          /gst number/i.test(`${finding.title} ${finding.description}`),
      ),
    ).toBe(true);
    expect(
      result!.findings.some(
        (finding) =>
          finding.type === "missing_information" &&
          /director/i.test(`${finding.title} ${finding.description}`),
      ),
    ).toBe(true);

    const fetched = (
      await request(context.app).get(`/api/runs/${runId}`).expect(200)
    ).body as RunDto;
    expect(fetched.result?.summary).toBe(result!.summary);
    expect(fetched.result?.findings).toHaveLength(result!.findings.length);
    expect(fetched.result?.comparisonTable).toHaveLength(
      result!.comparisonTable.length,
    );
  });
});
