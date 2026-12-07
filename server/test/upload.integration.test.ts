import { existsSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import type { RunDto, UploadItemResult } from "@workbench/shared";
import { createTestContext, type TestContext } from "./testContext.js";

describe("upload routes", () => {
  let context: TestContext | undefined;

  afterEach(async () => {
    await context?.close();
    context = undefined;
  });

  async function createRun(): Promise<string> {
    const response = await request(context!.app).post("/api/runs").expect(201);
    const run = response.body as RunDto;
    return run.id;
  }

  it("returns parsed, failed, and unsupported per-file results in one batch", async () => {
    context = await createTestContext();
    const runId = await createRun();
    const response = await request(context.app)
      .post(`/api/runs/${runId}/documents`)
      .attach("files", Buffer.from("Company: Example Ltd\n"), {
        filename: "good.txt",
        contentType: "text/plain",
      })
      .attach("files", Buffer.from("%PDF-1.7\ncorrupt data"), {
        filename: "corrupt.pdf",
        contentType: "application/pdf",
      })
      .attach("files", Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00]), {
        filename: "renamed_binary.txt",
        contentType: "text/plain",
      })
      .attach("files", Buffer.from("unsupported format"), {
        filename: "unsupported.exe",
        contentType: "application/octet-stream",
      })
      .expect(200);
    const results = (response.body as { results: UploadItemResult[] }).results;

    expect(results.map((item) => item.ok)).toEqual([true, false, false, false]);
    expect(results[0]?.document?.status).toBe("parsed");
    expect(results[1]?.document?.status).toBe("failed");
    expect(results[1]?.error?.code).toBe("UNREADABLE_DOCUMENT");
    expect(results[2]?.document).toBeNull();
    expect(results[2]?.error?.code).toBe("UNSUPPORTED_TYPE");
    expect(results[3]?.document?.status).toBe("unsupported");
    expect(results[3]?.error?.code).toBe("UNSUPPORTED_TYPE");

    const run = (
      await request(context.app).get(`/api/runs/${runId}`).expect(200)
    ).body as RunDto;
    expect(run.documents.map((document) => document.status).sort()).toEqual([
      "failed",
      "parsed",
      "unsupported",
    ]);
  });

  it("rejects duplicate content in the same run", async () => {
    context = await createTestContext();
    const runId = await createRun();
    const content = Buffer.from("Unique document contents\n");

    await request(context.app)
      .post(`/api/runs/${runId}/documents`)
      .attach("files", content, {
        filename: "first.txt",
        contentType: "text/plain",
      })
      .expect(200);
    const response = await request(context.app)
      .post(`/api/runs/${runId}/documents`)
      .attach("files", content, {
        filename: "duplicate.txt",
        contentType: "text/plain",
      })
      .expect(200);
    const item = (response.body as { results: UploadItemResult[] }).results[0];

    expect(item?.ok).toBe(false);
    expect(item?.error?.code).toBe("VALIDATION_ERROR");
  });

  it("rejects too many files for a run", async () => {
    context = await createTestContext(1);
    const runId = await createRun();
    const response = await request(context.app)
      .post(`/api/runs/${runId}/documents`)
      .attach("files", Buffer.from("first"), { filename: "first.txt" })
      .attach("files", Buffer.from("second"), { filename: "second.txt" })
      .expect(400);

    expect(response.body).toMatchObject({
      error: { code: "TOO_MANY_FILES" },
    });
  });

  it("deletes a stored document and its database row", async () => {
    context = await createTestContext();
    const runId = await createRun();
    const uploadResponse = await request(context.app)
      .post(`/api/runs/${runId}/documents`)
      .attach("files", Buffer.from("Delete me\n"), {
        filename: "delete.txt",
        contentType: "text/plain",
      })
      .expect(200);
    const upload = (uploadResponse.body as { results: UploadItemResult[] })
      .results[0];
    const documentId = upload?.document?.id;
    expect(documentId).toBeDefined();

    const objectPath = join(
      context.storageDirectory,
      "runs",
      runId,
      documentId!,
    );
    expect(existsSync(objectPath)).toBe(true);
    await request(context.app)
      .delete(`/api/runs/${runId}/documents/${documentId}`)
      .expect(204);
    expect(existsSync(objectPath)).toBe(false);

    const run = (
      await request(context.app).get(`/api/runs/${runId}`).expect(200)
    ).body as RunDto;
    expect(run.documents).toHaveLength(0);
  });
});
