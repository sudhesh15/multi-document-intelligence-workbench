import type { AnalysisResult } from "@workbench/shared";
import { SourceChip } from "./SourceChip.js";

interface ComparisonTableProps {
  rows: AnalysisResult["comparisonTable"];
}

export function ComparisonTable({ rows }: ComparisonTableProps) {
  if (rows.length === 0)
    return (
      <EmptyState
        title="No comparison rows"
        detail="No shared attributes were available to compare."
      />
    );
  const documents =
    rows[0]?.cells.map((cell) => ({
      id: cell.documentId,
      name: cell.documentName,
    })) ?? [];
  return (
    <div className="table-wrap">
      <table className="comparison-table">
        <thead>
          <tr>
            <th scope="col">ATTRIBUTE</th>
            {documents.map((document) => (
              <th scope="col" key={document.id}>
                {document.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              className={`comparison-row comparison-${row.status}`}
              key={row.attribute}
            >
              <th scope="row">
                <span className="attribute-label">{row.attribute}</span>
                <span className={`comparison-status status-text-${row.status}`}>
                  {statusLabel(row.status)}
                </span>
              </th>
              {documents.map((document) => {
                const cell = row.cells.find(
                  (candidate) => candidate.documentId === document.id,
                );
                return (
                  <td key={document.id}>
                    {cell?.value === null || !cell ? (
                      <span className="not-found">Not found</span>
                    ) : (
                      <>
                        <span className="cell-value">{cell.value}</span>
                        {cell.source && <SourceChip source={cell.source} />}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function EmptyState({
  title,
  detail,
}: {
  title: string;
  detail: string;
}) {
  return (
    <div className="results-empty">
      <span aria-hidden="true">◇</span>
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}

function statusLabel(
  status: "consistent" | "inconsistent" | "partial",
): string {
  if (status === "inconsistent") return "DIFFERS";
  if (status === "partial") return "PARTIAL";
  return "MATCH";
}
