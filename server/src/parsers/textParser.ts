import { AppError } from "../errors.js";
import { enforceCharacterLimit, type Parser, type Segment } from "./Parser.js";

const LINES_PER_SEGMENT = 80;

export const textParser: Parser = {
  async parse(buffer, opts) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true })
        .decode(buffer)
        .replace(/\r\n?/g, "\n");
    } catch {
      throw new AppError(
        "UNREADABLE_DOCUMENT",
        "The text file is not valid UTF-8.",
        422,
      );
    }

    const lines = text.split("\n");
    const segments: Segment[] = [];
    for (let start = 0; start < lines.length; start += LINES_PER_SEGMENT) {
      const end = Math.min(start + LINES_PER_SEGMENT, lines.length);
      segments.push({
        index: segments.length,
        label: `lines ${start + 1}-${end}`,
        text: lines.slice(start, end).join("\n"),
        origin: "document",
      });
    }

    return enforceCharacterLimit(segments, opts.maxChars);
  },
};
