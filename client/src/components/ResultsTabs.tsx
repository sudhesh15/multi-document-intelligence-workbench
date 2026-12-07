import { useId, useState } from "react";
import type { AnalysisResult } from "@workbench/shared";
import { ComparisonTable } from "./ComparisonTable.js";
import { CopyButtons } from "./CopyButtons.js";
import { FindingsList } from "./FindingsList.js";
import { KeyValueView } from "./KeyValueView.js";
import { SummaryView } from "./SummaryView.js";

type TabId =
  "summary" | "comparison" | "discrepancies" | "missing" | "key-values";

interface ResultsTabsProps {
  prompt: string | null;
  result: AnalysisResult;
}

export function ResultsTabs({ prompt, result }: ResultsTabsProps) {
  const [activeTab, setActiveTab] = useState<TabId>("summary");
  const id = useId();
  const discrepancies = result.findings.filter(
    (finding) => finding.type === "discrepancy",
  );
  const missing = result.findings.filter(
    (finding) => finding.type === "missing_information",
  );
  const tabs: { id: TabId; label: string; count: number }[] = [
    { id: "summary", label: "Summary", count: 1 },
    {
      id: "comparison",
      label: "Comparison",
      count: result.comparisonTable.length,
    },
    {
      id: "discrepancies",
      label: "Discrepancies",
      count: discrepancies.length,
    },
    { id: "missing", label: "Missing information", count: missing.length },
    {
      id: "key-values",
      label: "Key values",
      count: result.keyValues?.length ?? 0,
    },
  ];

  return (
    <section className="results-section" aria-labelledby="results-heading">
      <div className="results-header">
        <div>
          <p className="eyebrow">03 / FINDINGS</p>
          <h2 id="results-heading">Analysis results</h2>
        </div>
        <CopyButtons prompt={prompt} result={result} />
      </div>
      <div className="results-card">
        <div
          className="result-tabs"
          role="tablist"
          aria-label="Analysis results"
        >
          {tabs.map((tab) => (
            <button
              key={tab.id}
              id={`${id}-${tab.id}-tab`}
              className={`result-tab${activeTab === tab.id ? " result-tab-active" : ""}`}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              aria-controls={`${id}-${tab.id}-panel`}
              tabIndex={activeTab === tab.id ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
              <span className="tab-count">{tab.count}</span>
            </button>
          ))}
        </div>
        <div
          id={`${id}-${activeTab}-panel`}
          className="result-tab-panel"
          role="tabpanel"
          aria-labelledby={`${id}-${activeTab}-tab`}
          tabIndex={0}
        >
          {activeTab === "summary" && <SummaryView result={result} />}
          {activeTab === "comparison" && (
            <ComparisonTable rows={result.comparisonTable} />
          )}
          {activeTab === "discrepancies" && (
            <FindingsList findings={result.findings} type="discrepancy" />
          )}
          {activeTab === "missing" && (
            <FindingsList
              findings={result.findings}
              type="missing_information"
            />
          )}
          {activeTab === "key-values" && (
            <KeyValueView fields={result.keyValues ?? []} />
          )}
        </div>
      </div>
    </section>
  );
}
