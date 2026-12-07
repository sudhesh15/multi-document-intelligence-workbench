import type { Finding } from "@workbench/shared";
import { KindBadge } from "./KindBadge.js";
import { SourceChip } from "./SourceChip.js";
import { EmptyState } from "./ComparisonTable.js";

interface FindingsListProps {
  findings: Finding[];
  type: "discrepancy" | "missing_information";
}

export function FindingsList({ findings, type }: FindingsListProps) {
  const items = findings
    .filter((finding) => finding.type === type)
    .sort(
      (left, right) =>
        severityRank[right.severity] - severityRank[left.severity],
    );
  if (items.length === 0) {
    return (
      <EmptyState
        title={
          type === "discrepancy"
            ? "No discrepancies found"
            : "No missing information flagged"
        }
        detail={
          type === "discrepancy"
            ? "The analysis did not identify differences in the reviewed fields."
            : "The analysis did not identify information missing across documents."
        }
      />
    );
  }

  return (
    <div className="findings-list">
      {items.map((finding) => (
        <article
          className={`finding-card severity-${finding.severity}`}
          key={finding.id}
        >
          <div className="finding-card-top">
            <span
              className={`severity-label severity-label-${finding.severity}`}
            >
              {finding.severity}
            </span>
            <KindBadge kind={finding.kind} />
          </div>
          <h3>{finding.title}</h3>
          <p className="finding-description">{finding.description}</p>
          {finding.sources.length > 0 && (
            <div className="finding-sources">
              <span className="source-list-label">SOURCES</span>
              {finding.sources.map((source) => (
                <SourceChip key={source.fieldId} source={source} />
              ))}
            </div>
          )}
          {finding.checkedDocuments && finding.checkedDocuments.length > 0 && (
            <div className="checked-documents">
              <span className="source-list-label">CHECKED DOCUMENTS</span>
              <span>
                {finding.checkedDocuments
                  .map((document) => document.name)
                  .join(", ")}
              </span>
            </div>
          )}
        </article>
      ))}
    </div>
  );
}

const severityRank = { high: 4, medium: 3, low: 2, info: 1 } as const;
