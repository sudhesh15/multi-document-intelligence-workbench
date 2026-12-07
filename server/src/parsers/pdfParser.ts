import { extractText } from "unpdf";
import { AppError } from "../errors.js";
import { enforceCharacterLimit, type Parser, type Segment } from "./Parser.js";

const NO_TEXT_MESSAGE =
  "No extractable text found. The PDF may be scanned or image-only (OCR is not supported).";

export const pdfParser: Parser = {
  async parse(buffer, opts) {
    try {
      const result = await extractText(buffer, { mergePages: false });
      const pages = Array.isArray(result.text) ? result.text : [result.text];
      const trimmedTextLength = pages
        .map((page) => page.trim())
        .join("").length;

      if (trimmedTextLength < 20) {
        throw new AppError("UNREADABLE_DOCUMENT", NO_TEXT_MESSAGE, 422);
      }

      const segments: Segment[] = pages.map((text, index) => ({
        index,
        label: `page ${index + 1}`,
        text,
        origin: "document",
      }));
      return enforceCharacterLimit(segments, opts.maxChars);
    } catch (error: unknown) {
      if (error instanceof AppError) throw error;
      throw new AppError(
        "UNREADABLE_DOCUMENT",
        "The PDF could not be read.",
        422,
      );
    }
  },
};
