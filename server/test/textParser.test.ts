import { describe, expect, it } from "vitest";
import { AppError } from "../src/errors.js";
import { textParser } from "../src/parsers/textParser.js";

describe("textParser", () => {
  it("normalizes line endings and groups about 80 lines per segment", async () => {
    const input = Array.from(
      { length: 81 },
      (_, index) => `line ${index + 1}`,
    ).join("\r\n");
    const parsed = await textParser.parse(Buffer.from(input), {
      maxChars: 10_000,
    });

    expect(parsed.segments).toHaveLength(2);
    expect(parsed.segments[0]?.label).toBe("lines 1-80");
    expect(parsed.segments[1]?.label).toBe("lines 81-81");
    expect(parsed.segments[0]?.text).not.toContain("\r");
  });

  it("truncates text at the configured character limit", async () => {
    const parsed = await textParser.parse(Buffer.from("abcdefghij"), {
      maxChars: 4,
    });

    expect(parsed.segments[0]?.text).toBe("abcd");
    expect(parsed.totalChars).toBe(10);
    expect(parsed.truncated).toBe(true);
  });

  it("rejects invalid UTF-8", async () => {
    await expect(
      textParser.parse(Buffer.from([0xff, 0xfe]), { maxChars: 100 }),
    ).rejects.toMatchObject<AppError>({
      code: "UNREADABLE_DOCUMENT",
    });
  });
});
