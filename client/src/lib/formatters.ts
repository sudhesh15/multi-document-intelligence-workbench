import type { AnalysisResult } from "@workbench/shared";

export function formatAsJson(result: AnalysisResult): string {
  return JSON.stringify(result, null, 2);
}

export function formatAsMarkdown(
  prompt: string | null,
  result: AnalysisResult,
): string {
  const documentNames = [
    ...new Set(
      result.comparisonTable.flatMap((row) =>
        row.cells.map((cell) => cell.documentName),
      ),
    ),
  ];
  const lines = [
    "# Document analysis",
    "",
    "## Instruction",
    prompt || "No instruction recorded.",
    "",
    "## Summary [AI interpretation]",
    result.summary,
    "",
    "## Comparison",
    `| Attribute | Status | ${documentNames.map(escapeCell).join(" | ")} |`,
    `| --- | --- | ${documentNames.map(() => "---").join(" | ")} |`,
  ];

  for (const row of result.comparisonTable) {
    lines.push(
      `| ${escapeCell(row.attribute)} | ${row.status} | ${documentNames.map((name) => escapeCell(row.cells.find((cell) => cell.documentName === name)?.value ?? "Not found")).join(" | ")} |`,
    );
  }

  for (const title of ["Discrepancies", "Missing information"]) {
    const findingType =
      title === "Discrepancies" ? "discrepancy" : "missing_information";
    lines.push("", `## ${title}`);
    const findings = result.findings.filter(
      (finding) => finding.type === findingType,
    );
    if (findings.length === 0) lines.push("", "None identified.");
    for (const finding of findings) {
      lines.push(
        "",
        `### ${finding.title} [${kindLabel(finding.kind)}]`,
        finding.description,
      );
      for (const source of finding.sources) {
        lines.push(
          `Source: ${source.documentName}${source.location ? ` (${source.location})` : ""}: "${source.evidence.replaceAll('"', '\\"')}"`,
        );
      }
      if (finding.checkedDocuments)
        lines.push(
          `Checked documents: ${finding.checkedDocuments.map((document) => document.name).join(", ")}`,
        );
    }
  }

  lines.push("", "## Key values");
  for (const field of result.keyValues ?? []) {
    lines.push(
      `- **${field.documentName} — ${field.label}:** ${field.value}${field.origin === "parser_computed" ? " (Computed by parser)" : ""}`,
    );
    lines.push(
      `  Source: ${field.documentName}${field.location ? ` (${field.location})` : ""}: "${field.evidence.replaceAll('"', '\\"')}"`,
    );
  }
  if (result.warnings.length > 0)
    lines.push(
      "",
      "## Warnings",
      ...result.warnings.map((warning) => `- ${warning}`),
    );
  return lines.join("\n");
}

function escapeCell(value: string): string {
  return value.replaceAll("|", "\\|").replaceAll("\n", " ");
}

function kindLabel(kind: "extracted_fact" | "ai_interpretation"): string {
  return kind === "extracted_fact" ? "Extracted fact" : "AI interpretation";
}
