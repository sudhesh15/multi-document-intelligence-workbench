import type { DocumentDto } from "@workbench/shared";

interface DocumentListProps {
  documents: DocumentDto[];
  removingId?: string | null;
  onRemove(documentId: string): void;
}

const statusLabels: Record<DocumentDto["status"], string> = {
  uploaded: "Uploaded",
  parsed: "Parsed",
  failed: "Failed",
  unsupported: "Unsupported",
};

export function DocumentList({
  documents,
  removingId,
  onRemove,
}: DocumentListProps) {
  if (documents.length === 0) {
    return (
      <div className="empty-documents">
        <span aria-hidden="true">▤</span>
        <p>Your document list is empty.</p>
        <small>Add files above to get started.</small>
      </div>
    );
  }

  return (
    <ul className="document-list">
      {documents.map((document) => (
        <li className="document-row" key={document.id}>
          <div
            className={`file-glyph file-${document.detectedType ?? "unknown"}`}
            aria-hidden="true"
          >
            {(document.detectedType ?? "FILE").toUpperCase()}
          </div>
          <div className="document-info">
            <span className="document-name" title={document.originalName}>
              {document.originalName}
            </span>
            <span className="document-meta">
              {document.detectedType?.toUpperCase() ?? "Unknown type"}{" "}
              <span aria-hidden="true">·</span>{" "}
              {formatBytes(document.sizeBytes)}
            </span>
            {document.errorMessage && (
              <span className="document-error">{document.errorMessage}</span>
            )}
            {document.truncated && (
              <span className="document-warning">
                Content truncated at{" "}
                {document.textLength?.toLocaleString() ??
                  "the configured limit"}{" "}
                characters
              </span>
            )}
          </div>
          <span className={`status-pill status-${document.status}`}>
            <span className="status-dot" aria-hidden="true" />
            {statusLabels[document.status]}
          </span>
          <button
            className="remove-button"
            type="button"
            aria-label={`Remove ${document.originalName}`}
            title="Remove document"
            disabled={removingId === document.id}
            onClick={() => onRemove(document.id)}
          >
            {removingId === document.id ? "…" : "×"}
          </button>
        </li>
      ))}
    </ul>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
