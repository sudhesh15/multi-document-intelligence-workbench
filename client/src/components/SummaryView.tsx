import type { AnalysisResult } from "@workbench/shared";
import { KindBadge } from "./KindBadge.js";

interface SummaryViewProps {
  result: AnalysisResult;
}

export function SummaryView({ result }: SummaryViewProps) {
  const discrepancies = result.findings.filter(
    (finding) => finding.type === "discrepancy",
  ).length;
  const missing = result.findings.filter(
    (finding) => finding.type === "missing_information",
  ).length;
  return (
    <div className="summary-view">
      <div className="summary-card">
        <div className="summary-card-top">
          <span className="result-kicker">CONSOLIDATED OVERVIEW</span>
          <KindBadge kind="ai_interpretation" />
        </div>
        <p className="summary-copy">{result.summary}</p>
      </div>
      <div className="summary-stats">
        <div>
          <span className="stat-value">{result.comparisonTable.length}</span>
          <span className="stat-label">Attributes reviewed</span>
        </div>
        <div>
          <span className="stat-value">{discrepancies}</span>
          <span className="stat-label">Discrepancies</span>
        </div>
        <div>
          <span className="stat-value">{missing}</span>
          <span className="stat-label">Missing information</span>
        </div>
      </div>
    </div>
  );
}
