import { useRef, useState } from "react";

const ALLOWED_EXTENSIONS = ["pdf", "txt", "csv"];
const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const MAX_FILES_PER_RUN = 10;

interface UploadPanelProps {
  disabled?: boolean;
  existingFileCount: number;
  onUpload(files: File[]): Promise<void>;
}

export function UploadPanel({
  disabled = false,
  existingFileCount,
  onUpload,
}: UploadPanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function acceptFiles(files: FileList | File[]) {
    const selected = Array.from(files);
    const remaining = MAX_FILES_PER_RUN - existingFileCount;
    const accepted: File[] = [];
    const rejected: string[] = [];
    for (const file of selected) {
      const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
      if (!ALLOWED_EXTENSIONS.includes(extension)) {
        rejected.push(`${file.name}: choose a PDF, TXT, or CSV file.`);
      } else if (file.size === 0) {
        rejected.push(`${file.name}: the file is empty.`);
      } else if (file.size > MAX_FILE_SIZE_BYTES) {
        rejected.push(`${file.name}: the file exceeds the 10 MB limit.`);
      } else if (accepted.length >= remaining) {
        rejected.push(`${file.name}: the run limit is 10 files.`);
      } else {
        accepted.push(file);
      }
    }
    setNotice(rejected.length > 0 ? rejected.join(" ") : null);
    if (accepted.length === 0) return;

    setUploading(true);
    try {
      await onUpload(accepted);
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <section className="panel upload-panel" aria-labelledby="upload-heading">
      <div className="section-heading">
        <div>
          <p className="eyebrow">01 / DOCUMENTS</p>
          <h2 id="upload-heading">Add your documents</h2>
        </div>
        <span className="step-mark" aria-hidden="true">
          01
        </span>
      </div>
      <div
        className={`dropzone${dragging ? " dropzone-active" : ""}${disabled || uploading ? " dropzone-disabled" : ""}`}
        onDragEnter={(event) => {
          event.preventDefault();
          if (!disabled && !uploading) setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (
            !event.currentTarget.contains(event.relatedTarget as Node | null)
          ) {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          if (!disabled && !uploading)
            void acceptFiles(event.dataTransfer.files);
        }}
      >
        <input
          ref={inputRef}
          className="visually-hidden"
          type="file"
          multiple
          accept=".pdf,.txt,.csv"
          disabled={disabled || uploading}
          onChange={(event) =>
            void acceptFiles(event.currentTarget.files ?? [])
          }
          aria-label="Choose documents to upload"
        />
        <div className="upload-icon" aria-hidden="true">
          ↑
        </div>
        <div>
          <p className="dropzone-title">
            Drop files here or{" "}
            <button
              className="text-button"
              type="button"
              disabled={disabled || uploading}
              onClick={() => inputRef.current?.click()}
            >
              browse your device
            </button>
          </p>
          <p className="dropzone-hint">
            PDF, TXT, or CSV · up to 10 MB per file · 10 files per run
          </p>
        </div>
        {uploading && (
          <span className="upload-progress" role="status">
            Uploading…
          </span>
        )}
      </div>
      {notice && (
        <p className="inline-notice" role="alert">
          {notice}
        </p>
      )}
    </section>
  );
}
