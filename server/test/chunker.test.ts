import { describe, expect, it } from "vitest";
import { chunkSegments } from "../src/parsers/chunker.js";

describe("chunkSegments", () => {
  it("groups segments without exceeding the chunk size", () => {
    const chunks = chunkSegments(
      [
        { index: 0, label: "page 1", text: "first", origin: "document" },
        { index: 1, label: "page 2", text: "second", origin: "document" },
        { index: 2, label: "page 3", text: "third", origin: "document" },
      ],
      { maxChars: 12, overlapChars: 2 },
    );

    expect(chunks).toHaveLength(2);
    expect(chunks[0]).toEqual({
      labels: ["page 1", "page 2"],
      text: "first\nsecond",
    });
    expect(chunks.every((chunk) => chunk.text.length <= 12)).toBe(true);
  });

  it("splits oversized segments by lines and adds bounded context overlap", () => {
    const chunks = chunkSegments(
      [
        {
          index: 0,
          label: "rows 1-10",
          text: "123456\nabcdef\nuvwxyz",
          origin: "document",
        },
      ],
      { maxChars: 10, overlapChars: 2 },
    );

    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks.every((chunk) => chunk.text.length <= 10)).toBe(true);
    expect(chunks.every((chunk) => chunk.labels.length > 0)).toBe(true);
    expect(chunks[1]?.text.startsWith(chunks[0]?.text.slice(-2) ?? "")).toBe(
      true,
    );
  });

  it("handles zero overlap without repeating the previous chunk", () => {
    const chunks = chunkSegments(
      [
        {
          index: 0,
          label: "lines 1-3",
          text: "12345\n67890",
          origin: "document",
        },
      ],
      { maxChars: 5, overlapChars: 0 },
    );

    expect(chunks.map((chunk) => chunk.text)).toEqual(["12345", "67890"]);
  });
});
