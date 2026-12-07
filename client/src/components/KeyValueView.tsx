import type { AnalysisResult } from "@workbench/shared";
import { EmptyState } from "./ComparisonTable.js";
import { SourceChip } from "./SourceChip.js";

interface KeyValueViewProps {
  fields: NonNullable<AnalysisResult["keyValues"]>;
}

export function KeyValueView({ fields }: KeyValueViewProps) {
  if (fields.length === 0) {
    return (
      <EmptyState
        title="No extracted values"
        detail="Run an analysis to see values found in each document."
      />
    );
  }

  const grouped = groupBy(fields, (field) => field.documentId);
  return (
    <div className="key-value-documents">
      {[...grouped.entries()].map(([documentId, documentFields]) => {
        const documentName = documentFields[0]?.documentName ?? "Document";
        const categories = groupBy(documentFields, (field) => field.category);
        return (
          <section className="key-value-document" key={documentId}>
            <div className="key-value-document-heading">
              <span className="file-glyph">DOC</span>
              <div>
                <span className="result-kicker">DOCUMENT</span>
                <h3>{documentName}</h3>
              </div>
              <span className="field-count">
                {documentFields.length} values
              </span>
            </div>
            {[...categories.entries()].map(([category, categoryFields]) => (
              <div className="key-value-category" key={category}>
                <h4>{category}</h4>
                <div className="key-value-grid">
                  {categoryFields.map((field) => (
                    <article className="key-value-card" key={field.fieldId}>
                      <div className="key-value-label-row">
                        <span className="key-value-label">{field.label}</span>
                        {field.origin === "parser_computed" && (
                          <span className="computed-label">
                            COMPUTED BY PARSER
                          </span>
                        )}
                      </div>
                      <p className="key-value-value">{field.value}</p>
                      <SourceChip
                        source={{
                          documentId: field.documentId,
                          documentName: field.documentName,
                          fieldId: field.fieldId,
                          evidence: field.evidence,
                          location: field.location,
                          verified: field.verified,
                        }}
                      />
                    </article>
                  ))}
                </div>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}

function groupBy<T, K>(items: T[], keyFor: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const key = keyFor(item);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  return groups;
}
