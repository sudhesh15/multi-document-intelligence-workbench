import type { DetectedType } from "@workbench/shared";
import type { Parser } from "./Parser.js";
import { csvParser } from "./csvParser.js";
import { pdfParser } from "./pdfParser.js";
import { textParser } from "./textParser.js";

const parsers: Record<DetectedType, Parser> = {
  pdf: pdfParser,
  txt: textParser,
  csv: csvParser,
};

export function getParser(detectedType: DetectedType): Parser {
  return parsers[detectedType];
}

export { chunkSegments } from "./chunker.js";
export type { Chunk, ChunkOptions } from "./chunker.js";
export type { ParsedDocument, Parser, Segment } from "./Parser.js";
