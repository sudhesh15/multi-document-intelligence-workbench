PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS analysis_runs (
  id            TEXT PRIMARY KEY,
  prompt        TEXT,
  status        TEXT NOT NULL CHECK (status IN ('created','analyzing','completed','failed')),
  summary       TEXT,
  warnings_json TEXT,
  llm_provider  TEXT,
  model         TEXT,
  error_message TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at  TEXT
);

CREATE TABLE IF NOT EXISTS documents (
  id             TEXT PRIMARY KEY,
  run_id         TEXT NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
  original_name  TEXT NOT NULL,
  storage_driver TEXT NOT NULL,
  bucket         TEXT,
  storage_key    TEXT,
  mime_type      TEXT,
  detected_type  TEXT,
  size_bytes     INTEGER NOT NULL,
  sha256         TEXT,
  status         TEXT NOT NULL CHECK (status IN ('uploaded','parsed','failed','unsupported')),
  error_message  TEXT,
  text_length    INTEGER,
  truncated      INTEGER NOT NULL DEFAULT 0,
  parsed_text    TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_documents_run ON documents(run_id);
CREATE INDEX IF NOT EXISTS idx_documents_sha ON documents(run_id, sha256);
CREATE UNIQUE INDEX IF NOT EXISTS idx_documents_sha_unique
  ON documents(run_id, sha256) WHERE sha256 IS NOT NULL;

CREATE TABLE IF NOT EXISTS extracted_fields (
  id          TEXT PRIMARY KEY,
  run_id      TEXT NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  key         TEXT NOT NULL,
  label       TEXT NOT NULL,
  value       TEXT NOT NULL,
  category    TEXT NOT NULL,
  evidence    TEXT NOT NULL,
  location    TEXT,
  verified    INTEGER NOT NULL DEFAULT 0,
  origin      TEXT NOT NULL DEFAULT 'llm_extracted'
              CHECK (origin IN ('llm_extracted','parser_computed'))
);
CREATE INDEX IF NOT EXISTS idx_fields_run ON extracted_fields(run_id);

CREATE TABLE IF NOT EXISTS findings (
  id                     TEXT PRIMARY KEY,
  run_id                 TEXT NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
  type                   TEXT NOT NULL,
  kind                   TEXT NOT NULL CHECK (kind IN ('extracted_fact','ai_interpretation')),
  title                  TEXT NOT NULL,
  description            TEXT NOT NULL,
  severity               TEXT NOT NULL,
  verification           TEXT NOT NULL,
  checked_documents_json TEXT,
  position               INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_findings_run ON findings(run_id);

CREATE TABLE IF NOT EXISTS finding_sources (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  finding_id  TEXT NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  field_id    TEXT NOT NULL REFERENCES extracted_fields(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comparison_rows (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id     TEXT NOT NULL REFERENCES analysis_runs(id) ON DELETE CASCADE,
  attribute  TEXT NOT NULL,
  status     TEXT NOT NULL,
  cells_json TEXT NOT NULL,
  position   INTEGER NOT NULL
);
