import { describe, expect, it } from "vitest";
import { AppError } from "../src/errors.js";
import { csvParser } from "../src/parsers/csvParser.js";

describe("csvParser", () => {
  it("renders data rows and computes numeric and date summaries", async () => {
    const csv = [
      "date,credit,debit",
      "2024-04-01,100.50,10.00",
      "2024-05-01,200.25,20.00",
    ].join("\n");

    const parsed = await csvParser.parse(Buffer.from(csv), {
      maxChars: 10_000,
    });

    expect(parsed.segments[0]).toMatchObject({
      label: "rows 1-2",
      origin: "document",
      text: "date=2024-04-01 | credit=100.50 | debit=10.00\ndate=2024-05-01 | credit=200.25 | debit=20.00",
    });
    expect(parsed.segments[1]).toMatchObject({
      label: "computed summary",
      origin: "parser_computed",
    });
    expect(parsed.segments[1]?.text).toContain("row_count: 2");
    expect(parsed.segments[1]?.text).toContain("total_credit_sum: 300.75");
    expect(parsed.segments[1]?.text).toContain("total_credit_min: 100.50");
    expect(parsed.segments[1]?.text).toContain("date_min_date: 2024-04-01");
    expect(parsed.segments[1]?.text).toContain("date_max_date: 2024-05-01");
    expect(parsed.truncated).toBe(false);
  });

  it("groups rows in blocks of about 50", async () => {
    const rows = Array.from(
      { length: 51 },
      (_, index) => `name${index},${index}`,
    );
    const csv = ["name,value", ...rows].join("\n");

    const parsed = await csvParser.parse(Buffer.from(csv), {
      maxChars: 100_000,
    });

    expect(parsed.segments[0]?.label).toBe("rows 1-50");
    expect(parsed.segments[1]?.label).toBe("rows 51-51");
    expect(parsed.segments[2]?.label).toBe("computed summary");
  });

  it("marks content as truncated at the character limit", async () => {
    const parsed = await csvParser.parse(
      Buffer.from("name,value\nalpha,123\nbeta,456"),
      { maxChars: 12 },
    );

    expect(parsed.truncated).toBe(true);
    expect(parsed.segments.map((segment) => segment.text).join("").length).toBe(
      12,
    );
    expect(parsed.totalChars).toBeGreaterThan(12);
    expect(parsed.warnings).toHaveLength(1);
  });

  it("rejects malformed CSV and files without data rows", async () => {
    await expect(
      csvParser.parse(Buffer.from('name,value\n"unterminated,1'), {
        maxChars: 100,
      }),
    ).rejects.toMatchObject<AppError>({
      code: "UNREADABLE_DOCUMENT",
    });
    await expect(
      csvParser.parse(Buffer.from("name,value\n"), { maxChars: 100 }),
    ).rejects.toMatchObject<AppError>({
      code: "UNREADABLE_DOCUMENT",
    });
  });
});
