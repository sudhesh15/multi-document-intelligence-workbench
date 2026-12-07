import Papa from "papaparse";
import { AppError } from "../errors.js";
import { enforceCharacterLimit, type Parser, type Segment } from "./Parser.js";

const ROWS_PER_SEGMENT = 50;

interface CsvRow {
  [column: string]: string;
}

function parseNumeric(value: string): number | null {
  const normalized = value.trim().replace(/,/g, "");
  if (!normalized) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function parseDate(value: string, dateColumn: boolean): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!dateColumn && !/^\d{4}-\d{1,2}-\d{1,2}(?:[T ].*)?$/.test(trimmed)) {
    return null;
  }
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10);
}

function buildComputedSummary(rows: CsvRow[], columns: string[]): string {
  const lines = [
    `row_count: ${rows.length}`,
    `column_names: ${columns.join(", ")}`,
  ];

  for (const column of columns) {
    const values = rows
      .map((row) => row[column] ?? "")
      .filter((value) => value.trim());
    const numericValues = values.map(parseNumeric);
    if (values.length > 0 && numericValues.every((value) => value !== null)) {
      const numbers = numericValues.filter(
        (value): value is number => value !== null,
      );
      const sum = numbers.reduce((total, value) => total + value, 0);
      const summaryKey =
        column.toLowerCase() === "credit"
          ? "total_credit"
          : column.toLowerCase() === "debit"
            ? "total_debit"
            : column;
      lines.push(`${summaryKey}_sum: ${sum.toFixed(2)}`);
      lines.push(`${summaryKey}_min: ${Math.min(...numbers).toFixed(2)}`);
      lines.push(`${summaryKey}_max: ${Math.max(...numbers).toFixed(2)}`);
      continue;
    }

    const dateColumn = /date|time/i.test(column);
    const dates = values.map((value) => parseDate(value, dateColumn));
    if (dates.length > 0 && dates.every((value) => value !== null)) {
      const normalizedDates = dates
        .filter((value): value is string => value !== null)
        .sort();
      lines.push(`${column}_min_date: ${normalizedDates[0]}`);
      lines.push(`${column}_max_date: ${normalizedDates.at(-1)}`);
    }
  }

  return lines.join("\n");
}

export const csvParser: Parser = {
  async parse(buffer, opts) {
    let source: string;
    try {
      source = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      throw new AppError(
        "UNREADABLE_DOCUMENT",
        "The CSV file is not valid UTF-8.",
        422,
      );
    }
    const result = Papa.parse<CsvRow>(source, {
      header: true,
      dynamicTyping: false,
      skipEmptyLines: "greedy",
    });
    const columns = result.meta.fields;
    if (
      !columns ||
      columns.length === 0 ||
      result.data.length === 0 ||
      result.errors.length > 0
    ) {
      throw new AppError(
        "UNREADABLE_DOCUMENT",
        "The CSV file is malformed or has no data rows.",
        422,
      );
    }

    const rows = result.data;
    const segments: Segment[] = [];
    for (let start = 0; start < rows.length; start += ROWS_PER_SEGMENT) {
      const end = Math.min(start + ROWS_PER_SEGMENT, rows.length);
      const text = rows
        .slice(start, end)
        .map((row) =>
          columns.map((column) => `${column}=${row[column] ?? ""}`).join(" | "),
        )
        .join("\n");
      segments.push({
        index: segments.length,
        label: `rows ${start + 1}-${end}`,
        text,
        origin: "document",
      });
    }

    segments.push({
      index: segments.length,
      label: "computed summary",
      text: buildComputedSummary(rows, columns),
      origin: "parser_computed",
    });

    return enforceCharacterLimit(segments, opts.maxChars);
  },
};
