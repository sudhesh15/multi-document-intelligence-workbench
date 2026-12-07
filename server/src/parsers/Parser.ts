export interface Segment {
  index: number;
  label: string;
  text: string;
  origin: "document" | "parser_computed";
}

export interface ParsedDocument {
  segments: Segment[];
  totalChars: number;
  truncated: boolean;
  warnings: string[];
}

export interface Parser {
  parse(buffer: Buffer, opts: { maxChars: number }): Promise<ParsedDocument>;
}

export function enforceCharacterLimit(
  segments: Segment[],
  maxChars: number,
): ParsedDocument {
  const totalChars = segments.reduce(
    (total, segment) => total + segment.text.length,
    0,
  );
  const limitedSegments: Segment[] = [];
  let remaining = maxChars;
  let truncated = false;

  for (const segment of segments) {
    if (remaining <= 0) {
      truncated = true;
      break;
    }

    const text = segment.text.slice(0, remaining);
    limitedSegments.push({ ...segment, index: limitedSegments.length, text });
    remaining -= text.length;
    if (text.length < segment.text.length) {
      truncated = true;
      break;
    }
  }

  return {
    segments: limitedSegments,
    totalChars,
    truncated,
    warnings: truncated
      ? [`Document text was truncated at ${maxChars} characters.`]
      : [],
  };
}
