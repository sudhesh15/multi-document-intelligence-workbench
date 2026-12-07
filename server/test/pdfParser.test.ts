import { describe, expect, it } from "vitest";
import { AppError } from "../src/errors.js";
import { pdfParser } from "../src/parsers/pdfParser.js";

function makePdf(content: string): Buffer {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  const chunks: Buffer[] = [Buffer.from("%PDF-1.4\n")];
  const offsets = [0];

  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.concat(chunks).length);
    chunks.push(Buffer.from(`${index + 1} 0 obj\n${object}\nendobj\n`));
  }

  const xrefOffset = Buffer.concat(chunks).length;
  const xref = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets
      .slice(1)
      .map((offset) => `${offset.toString().padStart(10, "0")} 00000 n `),
    "trailer",
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    "startxref",
    String(xrefOffset),
    "%%EOF",
  ].join("\n");
  chunks.push(Buffer.from(xref));
  return Buffer.concat(chunks);
}

describe("pdfParser", () => {
  it("extracts text into page-labelled segments", async () => {
    const pdf = makePdf(
      "BT /F1 12 Tf 72 720 Td (This PDF contains enough readable text.) Tj ET",
    );
    const parsed = await pdfParser.parse(pdf, { maxChars: 1_000 });

    expect(parsed.segments).toHaveLength(1);
    expect(parsed.segments[0]?.label).toBe("page 1");
    expect(parsed.segments[0]?.text).toContain(
      "This PDF contains enough readable text.",
    );
  });

  it("reports PDFs with too little extractable text as scanned or image-only", async () => {
    const pdf = makePdf("BT /F1 12 Tf 72 720 Td () Tj ET");

    await expect(
      pdfParser.parse(pdf, { maxChars: 1_000 }),
    ).rejects.toMatchObject<AppError>({
      code: "UNREADABLE_DOCUMENT",
      message:
        "No extractable text found. The PDF may be scanned or image-only (OCR is not supported).",
    });
  });

  it("maps corrupt PDF input to UNREADABLE_DOCUMENT", async () => {
    await expect(
      pdfParser.parse(Buffer.from("%PDF-1.7\nnot a real PDF"), {
        maxChars: 1_000,
      }),
    ).rejects.toMatchObject<AppError>({ code: "UNREADABLE_DOCUMENT" });
  });
});
