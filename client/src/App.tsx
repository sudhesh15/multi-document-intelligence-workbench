import { useState } from "react";
import {
  ApiClientError,
  analyze,
  deleteDocument,
  uploadDocuments,
} from "./api/client.js";
import { DocumentList } from "./components/DocumentList.js";
import { ResultsTabs } from "./components/ResultsTabs.js";
import { PromptBox } from "./components/PromptBox.js";
import { UploadPanel } from "./components/UploadPanel.js";
import { WarningsBanner } from "./components/WarningsBanner.js";
import { useRun } from "./hooks/useRun.js";
import "./styles.css";

export function App() {
  const { run, loading, error: startupError, refresh, updateRun } = useRun();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [resultsVisible, setResultsVisible] = useState(false);

  async function handleUpload(files: File[]) {
    if (!run) return;
    setError(null);
    setResultsVisible(false);
    try {
      const results = await uploadDocuments(run.id, files);
      await refresh();
      const rejected = results.filter((item) => !item.ok);
      if (rejected.length > 0) {
        setError(
          rejected
            .map(
              (item) =>
                `${item.fileName}: ${item.error?.message ?? "Upload failed."}`,
            )
            .join(" "),
        );
      }
    } catch (cause: unknown) {
      setError(messageFor(cause));
    }
  }

  async function handleRemove(documentId: string) {
    if (!run) return;
    setError(null);
    setRemovingId(documentId);
    try {
      await deleteDocument(run.id, documentId);
      await refresh();
      setResultsVisible(false);
    } catch (cause: unknown) {
      setError(messageFor(cause));
    } finally {
      setRemovingId(null);
    }
  }

  async function handleAnalyze(prompt: string) {
    if (!run) return;
    setError(null);
    setResultsVisible(false);
    setBusy(true);
    try {
      updateRun(await analyze(run.id, { prompt }));
      setResultsVisible(true);
    } catch (cause: unknown) {
      setError(messageFor(cause));
    } finally {
      setBusy(false);
    }
  }

  const parsedCount =
    run?.documents.filter((document) => document.status === "parsed").length ??
    0;

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#top" aria-label="Workbench home">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span className="brand-name">
            folio<span>.</span>
          </span>
          <span className="brand-divider" />
          <span className="brand-caption">DOCUMENT INTELLIGENCE</span>
        </a>
        <div className="topbar-right">
          <span className="privacy-note">
            <span className="privacy-dot" /> Private workspace
          </span>
          <span className="avatar" aria-label="Reviewer">
            R
          </span>
        </div>
      </header>

      <main id="top" className="workspace">
        <div className="page-intro">
          <div>
            <p className="eyebrow">
              ANALYSIS WORKSPACE <span className="intro-rule" />
            </p>
            <h1>
              Make sense of
              <br />
              <span>the fine print.</span>
            </h1>
            <p className="intro-copy">
              Bring your documents together. Find the details, differences, and
              missing pieces that matter.
            </p>
          </div>
          <div className="intro-art" aria-hidden="true">
            <div className="art-orbit orbit-one" />
            <div className="art-orbit orbit-two" />
            <div className="art-paper paper-back">
              <i />
              <i />
              <i />
            </div>
            <div className="art-paper paper-front">
              <b />
              <i />
              <i />
              <i />
              <i />
              <span>✓</span>
            </div>
            <div className="art-spark">✳</div>
          </div>
        </div>

        {loading && (
          <div className="notice loading-notice" role="status">
            <span className="spinner" /> Preparing your workspace…
          </div>
        )}
        {(startupError || error) && (
          <div className="notice error-notice" role="alert">
            <span aria-hidden="true">!</span>
            {startupError ?? error}
          </div>
        )}
        <div className="work-grid">
          <div className="main-column">
            <UploadPanel
              disabled={!run || loading || busy}
              existingFileCount={run?.documents.length ?? 0}
              onUpload={handleUpload}
            />
            <section
              className="panel documents-panel"
              aria-labelledby="documents-heading"
            >
              <div className="section-heading document-heading">
                <div>
                  <p className="eyebrow">YOUR FILES</p>
                  <h2 id="documents-heading">
                    Documents{" "}
                    <span className="count-badge">
                      {run?.documents.length ?? 0}
                    </span>
                  </h2>
                </div>
                <span className="document-limit">
                  {run?.documents.length ?? 0} / 10
                </span>
              </div>
              <DocumentList
                documents={run?.documents ?? []}
                removingId={removingId}
                onRemove={(documentId) => void handleRemove(documentId)}
              />
            </section>
          </div>
          <div className="side-column">
            <PromptBox
              parsedDocumentCount={parsedCount}
              disabled={!run || loading}
              busy={busy}
              onAnalyze={handleAnalyze}
            />
            <aside className="privacy-card">
              <span className="privacy-icon" aria-hidden="true">
                ◈
              </span>
              <div>
                <strong>Your documents stay yours.</strong>
                <p>
                  Files are processed privately and used only to prepare this
                  analysis.
                </p>
              </div>
            </aside>
          </div>
        </div>
        {resultsVisible && run?.result && (
          <div className="results-workspace">
            <WarningsBanner warnings={run.result.warnings} />
            <ResultsTabs prompt={run.prompt} result={run.result} />
          </div>
        )}
        <footer className="page-footer">
          <span>FOLIO WORKBENCH</span>
          <span>Structured review, made clearer.</span>
        </footer>
      </main>
    </div>
  );
}

function messageFor(cause: unknown): string {
  if (cause instanceof ApiClientError) return cause.message;
  return cause instanceof Error
    ? cause.message
    : "Something went wrong. Please try again.";
}
