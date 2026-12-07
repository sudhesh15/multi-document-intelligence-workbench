import type { Segment } from "./Parser.js";

export interface Chunk {
  labels: string[];
  text: string;
}

export interface ChunkOptions {
  maxChars: number;
  overlapChars: number;
}

function splitLongText(text: string, maxChars: number): string[] {
  const chunks: string[] = [];
  let current = "";

  for (const line of text.split("\n")) {
    if (line.length > maxChars) {
      if (current) chunks.push(current);
      current = "";
      for (let offset = 0; offset < line.length; offset += maxChars) {
        chunks.push(line.slice(offset, offset + maxChars));
      }
      continue;
    }

    const candidate = current ? `${current}\n${line}` : line;
    if (candidate.length > maxChars && current) {
      chunks.push(current);
      current = line;
    } else {
      current = candidate;
    }
  }

  if (current) chunks.push(current);
  return chunks;
}

export function chunkSegments(
  segments: Segment[],
  options: ChunkOptions,
): Chunk[] {
  if (options.maxChars <= 0) throw new RangeError("maxChars must be positive.");
  if (options.overlapChars < 0 || options.overlapChars >= options.maxChars) {
    throw new RangeError(
      "overlapChars must be nonnegative and smaller than maxChars.",
    );
  }

  const chunks: Chunk[] = [];
  let currentText = "";
  let currentLabels: string[] = [];

  const flushCurrent = () => {
    if (currentLabels.length === 0) return;
    chunks.push({ labels: [...new Set(currentLabels)], text: currentText });
    currentText = "";
    currentLabels = [];
  };

  for (const segment of segments) {
    if (segment.text.length <= options.maxChars) {
      const candidate = currentText
        ? `${currentText}\n${segment.text}`
        : segment.text;
      if (candidate.length > options.maxChars && currentLabels.length > 0)
        flushCurrent();
      currentText = currentText
        ? `${currentText}\n${segment.text}`
        : segment.text;
      currentLabels.push(segment.label);
      continue;
    }

    flushCurrent();
    const contentLimit = Math.max(1, options.maxChars - options.overlapChars);
    const pieces = splitLongText(segment.text, contentLimit);
    for (const piece of pieces) {
      const previous = chunks.at(-1)?.text ?? "";
      const overlap =
        chunks.length > 0 && options.overlapChars > 0
          ? previous.slice(-options.overlapChars)
          : "";
      const text = `${overlap}${piece}`;
      chunks.push({ labels: [segment.label], text });
    }
  }

  flushCurrent();
  return chunks;
}
