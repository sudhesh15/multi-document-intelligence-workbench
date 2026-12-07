import type { Source } from "@workbench/shared";

interface SourceChipProps {
  source: Source;
}

export function SourceChip({ source }: SourceChipProps) {
  return (
    <details className="source-chip">
      <summary>
        <span className="source-icon" aria-hidden="true">
          ↗
        </span>
        <span>{source.documentName}</span>
        {source.location && (
          <span className="source-location">{source.location}</span>
        )}
        {!source.verified && (
          <span className="unverified-label">Unverified</span>
        )}
      </summary>
      <div className="source-evidence">
        <span className="source-evidence-label">SOURCE EVIDENCE</span>
        <q>{source.evidence}</q>
        {!source.verified && (
          <span className="unverified-note">
            This quote could not be confirmed in the parsed document.
          </span>
        )}
      </div>
    </details>
  );
}
