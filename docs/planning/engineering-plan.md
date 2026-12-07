# Multi-Document Intelligence Workbench: Engineering Plan

**Purpose of this document:** explain _what_ we are building, _why_ it is designed this way, and _how_ we will deliver it within the session. This is the document to walk through in the "Engineering Plan" recording. The detailed build instructions live in `spec.md`.

---

## 1. Problem statement

A reviewer (for example an onboarding or compliance analyst) has several documents about one subject: an application form, a licence, a bank statement, a financial summary. They need to ask a question such as _"Identify inconsistencies between the application form and supporting documents"_ and get a **structured, source-traceable answer** rather than a wall of text.

The core engineering challenge is not "call an LLM". It is:

1. Keep each document separate from ingestion to output.
2. Make every finding traceable to the document and the exact evidence that supports it.
3. Clearly separate **what the documents literally say** from **what the AI infers**.
4. Fail gracefully on bad input.

## 2. Goals and non-goals

### Goals (in scope)

- Upload multiple documents (PDF, TXT, CSV) with strict validation.
- Store files in a private **AWS S3** bucket, with metadata in a relational DB.
- Parse each document into text segments that keep their location (page, row range).
- Accept a free-text analysis instruction.
- Analyse each document independently, then analyse them collectively.
- Present results as: consolidated summary, comparison table, discrepancy list, missing-information report, key-value extraction.
- Show source documents and evidence for every finding, with a verified/unverified indicator.
- Copy output (Markdown and JSON).
- Handle unsupported, corrupt, empty, oversized and scanned (no-text) documents without crashing.
- A real LLM provider (Claude) and a deterministic mock provider.

### Non-goals (documented as limitations or productionisation items)

- Authentication and multi-tenancy.
- OCR for scanned PDFs and images (detected and reported as "unreadable", not processed).
- Background job queue and horizontal scaling.
- Direct browser-to-S3 presigned uploads.
- Virus scanning.

## 3. Requirement traceability

| Requirement from the brief               | How we satisfy it                                                                                                     |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Upload multiple documents                | Multi-file upload endpoint and drag-and-drop UI, max files per run                                                    |
| At least two formats                     | PDF, TXT and CSV, each with a dedicated parser                                                                        |
| Extract content                          | Parser interface with one implementation per type, producing located segments                                         |
| User-defined prompt                      | Prompt box plus example prompt chips                                                                                  |
| Analyse independently and collectively   | Pass 1 (per document) then Pass 2 (cross-document)                                                                    |
| Structured output                        | Zod-validated schemas for both LLM passes                                                                             |
| Indicate supporting document per finding | Every finding carries `sources[]` (document, evidence quote, location)                                                |
| Copy output                              | "Copy as Markdown" and "Copy as JSON"                                                                                 |
| Handle bad documents                     | Per-file status (`parsed`, `failed`, `unsupported`) with a human-readable reason; one bad file never blocks the batch |
| Synthetic documents only                 | `samples/` with deliberately inconsistent fictional documents                                                         |
| Strong TypeScript                        | `strict` mode, shared Zod-derived types across client and server                                                      |
| Frontend/backend separation              | Separate packages communicating only over a typed REST API                                                            |
| Modular pipeline                         | Stages: validate, store, parse, chunk, extract, analyse, verify, persist                                              |
| Provenance                               | Field IDs plus server-side evidence verification                                                                      |
| Fact vs interpretation                   | `kind: extracted_fact                                                                                                 | ai_interpretation` on every finding |
| Secure file handling                     | Magic-byte check, size and count limits, generated object keys, private encrypted bucket                              |
| Large content                            | Per-document character cap, chunked extraction, visible truncation warning                                            |
| Automated test                           | Vitest unit and integration tests (see section 11)                                                                    |

## 4. Architecture

```mermaid
flowchart LR
  subgraph Client["Client: React + TypeScript (Vite)"]
    UI[Upload panel / Prompt box / Results tabs]
  end

  subgraph Server["Server: Node.js + Express + TypeScript"]
    API[REST routes + validation]
    VAL[File validator]
    STO[StorageProvider]
    PARSE[Parser registry: PDF / TXT / CSV]
    PIPE[Analysis pipeline]
    LLM[LLMProvider]
    VER[Evidence verifier]
    REPO[Repositories]
  end

  S3[(AWS S3 private bucket)]
  LOCAL[(Local disk fallback)]
  DB[(SQLite via better-sqlite3)]
  CLAUDE[[Claude API]]
  MOCK[[Mock provider]]

  UI -->|HTTPS JSON / multipart| API
  API --> VAL --> STO
  STO --> S3
  STO -.dev/test.-> LOCAL
  API --> PARSE --> PIPE
  PIPE --> LLM
  LLM --> CLAUDE
  LLM -.offline/test.-> MOCK
  PIPE --> VER --> REPO --> DB
  API --> REPO
```

### Key design principle: interfaces at every external boundary

`StorageProvider` (S3 or local), `LLMProvider` (Claude or mock), `Parser` (per file type) and repositories (DB access) are all interfaces. Business logic depends only on interfaces. This gives us deterministic tests, offline demos, and easy swaps in production.

## 5. Request flow

1. **Create run:** `POST /api/runs` creates an empty analysis run.
2. **Upload:** `POST /api/runs/:id/documents` (multipart). For each file, independently:
   validate (size, extension, magic bytes) → SHA-256 → upload to S3 under a generated key → insert metadata row → parse from the in-memory buffer → store parse status, text length, truncation flag.
3. **Analyse:** `POST /api/runs/:id/analyze` with the prompt.
   - **Pass 1:** one LLM call per document (per chunk for large documents) returns structured fields with evidence quotes. The server assigns each field a stable `fieldId`.
   - **Pass 2:** one LLM call receives the user prompt and the _structured fields_ from all documents (not raw text). It returns a summary, a comparison table and findings that reference `fieldId`s.
   - **Hydrate and verify:** the server resolves each `fieldId` to its document, evidence and location, and checks the evidence quote actually appears in the parsed document text.
   - **Persist** findings and sources.
4. **Fetch:** `GET /api/runs/:id` returns the run, documents, and results for rendering.

## 6. The AI design (the part that matters most)

### 6.1 Two-pass analysis, not one big prompt

|        | Pass 1: per document                                                          | Pass 2: collective                                                                                               |
| ------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Input  | One document's text (chunked if large)                                        | Structured fields from all documents plus the user prompt                                                        |
| Output | Fields: key, value, category, evidence quote, location                        | Summary, comparison table, findings                                                                              |
| Why    | Preserves document boundaries; keeps context small; extraction is independent | Reasoning over compact structured data is cheaper, more reliable and more auditable than reasoning over raw text |

### 6.2 Provenance by reference, not by trust

In Pass 2 the model **cites `fieldId`s, it does not re-type evidence**. The server looks up the evidence and location from Pass 1 data. This means the model cannot invent a source document or quote in Pass 2; an unknown `fieldId` is rejected.

### 6.3 Evidence verification

For every Pass 1 field the server checks that the evidence quote exists in the document's parsed text (normalised for whitespace and case). The result is stored as `verified`. The UI shows a warning on unverified evidence. This guards against hallucinated quotes.

### 6.4 Fact vs interpretation

Every finding has `kind`:

- `extracted_fact`: stated directly in one or more documents (for example "Licence number is TL-2019-04821 in document A").
- `ai_interpretation`: a judgement or inference (for example "The name difference is likely a typographical variation, not a different entity").

Rules enforced in code: facts must have at least one verified-resolvable source; discrepancies must reference at least two distinct documents; findings violating these rules are dropped and reported in `warnings`.

### 6.5 Deterministic computation where possible

LLMs are unreliable at arithmetic. For CSV files the parser computes column totals, row counts and date ranges in code and exposes them as a `[PARSER-COMPUTED SUMMARY]` segment. A bank statement's total credits is therefore a computed fact, not an LLM guess.

### 6.6 Prompt-injection posture

Document text is untrusted. It is wrapped in clearly delimited tags, the system prompt states that instructions inside documents must be ignored, and all model output is schema-validated before use. The UI renders output as plain text (never raw HTML).

## 7. Data model (summary)

```mermaid
erDiagram
  analysis_runs ||--o{ documents : has
  analysis_runs ||--o{ findings : produces
  documents ||--o{ extracted_fields : yields
  findings ||--o{ finding_sources : cites
  extracted_fields ||--o{ finding_sources : referenced_by
  documents ||--o{ finding_sources : supports
```

Full DDL is in `spec.md`. S3 holds the file bytes; the DB holds metadata (original name, key, hash, type, size, status, error) and all derived data.

## 8. Technology choices and rationale

| Choice                                  | Rationale                                                              | Alternative considered             |
| --------------------------------------- | ---------------------------------------------------------------------- | ---------------------------------- |
| React + Vite + TypeScript               | Mandatory; Vite gives the fastest setup                                | CRA (deprecated)                   |
| Node + Express + TypeScript             | Mandatory; Express is simple and well understood                       | Fastify (also fine)                |
| npm workspaces with a `shared` package  | One source of truth for Zod schemas and types across client and server | Duplicated types                   |
| SQLite (better-sqlite3)                 | Zero setup, relational, fast demo; repository layer isolates it        | PostgreSQL (the production target) |
| AWS S3 (SSE-S3, private)                | Durable object storage; separates bytes from metadata                  | Local disk only                    |
| Zod                                     | Runtime validation of API input and LLM output; infers TS types        | Hand-written validators            |
| Claude API with forced tool-call output | Reliable structured output; schema validated again server-side         | Free-text JSON parsing             |
| `unpdf` for PDFs                        | Page-aware text extraction, TypeScript friendly                        | `pdf-parse`, `pdfjs-dist`          |
| `papaparse` for CSV                     | Robust, streaming-capable                                              | Hand-rolled split                  |
| `file-type` for magic bytes             | Do not trust extension or client MIME                                  | MIME header only                   |
| Vitest + Supertest                      | Fast TS-native testing                                                 | Jest                               |

## 9. Security and error handling

**Security**

- Allowlist of extensions _and_ magic-byte verification; client MIME is ignored.
- Size limit per file and file count limit per run.
- Object keys are generated (`runs/{runId}/{documentId}`); user filenames are never used in paths. Original names are stored as data only.
- S3 bucket: block all public access, default encryption, least-privilege IAM (Put/Get/Delete on one prefix), credentials only from environment.
- `helmet`, CORS allowlist, rate limiting on upload and analyse.
- Input validation with Zod on every route.
- No document content in application logs.
- Synthetic data only.

**Error handling**

- One consistent error envelope: `{ error: { code, message, details? } }`.
- Per-file results: a batch upload returns a status for each file; one failure does not fail the others.
- Statuses: `parsed`, `failed` (corrupt or no extractable text), `unsupported` (type not allowed).
- LLM failures: retry with backoff on 429/5xx; one repair retry on schema validation failure; then a clear error to the user.
- Orphan cleanup: if the DB insert fails after the S3 upload, delete the object.

## 10. Handling large content

- Hard cap on characters parsed per document (configurable). Beyond it the text is truncated and `truncated = true` is shown in the UI.
- Documents are split into chunks on segment boundaries (page or row group) with a small overlap. Pass 1 runs per chunk, then fields are merged and de-duplicated.
- Pass 2 operates on structured fields, so its size is bounded by field count, not document length. If the count exceeds a cap, lower-priority categories are trimmed and a warning is returned.
- Concurrency-limited LLM calls with per-call timeouts.

## 11. Testing strategy

| Test                                                                                                       | Type        | What it proves                        |
| ---------------------------------------------------------------------------------------------------------- | ----------- | ------------------------------------- |
| File validator rejects a renamed executable and oversized files                                            | Unit        | Secure file handling                  |
| Evidence verifier flags a fabricated quote                                                                 | Unit        | Provenance integrity                  |
| Zod schemas reject malformed LLM output; repair retry works                                                | Unit        | Structured output                     |
| CSV parser computes correct totals                                                                         | Unit        | Deterministic facts                   |
| Full pipeline on `samples/` with the mock provider returns the planted discrepancies, each with ≥2 sources | Integration | End-to-end correctness and provenance |
| Upload route with one good and one corrupt file returns mixed statuses                                     | Integration | Graceful error handling               |

## 12. Delivery plan for the session

Adjust the time-boxes to the time you have. Commit at the end of every phase.

| Phase | Work                                                                    | Deliverable                         |
| ----- | ----------------------------------------------------------------------- | ----------------------------------- |
| 0     | Create GitHub repo, start screen recording, record the plan walkthrough | Repo and Engineering Plan recording |
| 1     | Monorepo scaffold, shared package, lint and TS config                   | Compiling skeleton                  |
| 2     | DB schema, repositories, storage providers (local first, then S3)       | Persistence layer                   |
| 3     | Upload route, validation, parsers                                       | Upload to parsed documents          |
| 4     | LLM interface, Zod schemas, mock provider, pipeline                     | End-to-end flow with mock           |
| 5     | Claude provider, verification, hydration                                | Real analysis                       |
| 6     | React UI: upload, prompt, result tabs, source chips, copy               | Usable product                      |
| 7     | Samples, tests, error-path polish                                       | Test suite green                    |
| 8     | README, final cleanup, record the execution demo                        | Submission                          |

## 13. Risks and mitigations

| Risk                       | Mitigation                                                                               |
| -------------------------- | ---------------------------------------------------------------------------------------- |
| Time pressure              | Build with the mock provider first so the flow is complete early; the real LLM is a swap |
| LLM returns malformed JSON | Forced tool call, Zod validation, one repair retry                                       |
| LLM hallucinates evidence  | Verification step and `verified` flag                                                    |
| PDF parsing quirks         | Use clean text-based sample PDFs; report scanned PDFs as unreadable                      |
| AWS setup friction         | Local storage driver; create the bucket and IAM user before recording                    |
| Scope creep                | Anything outside section 2 goes into README limitations                                  |

## 14. Productionisation (for the README)

- PostgreSQL with migrations, connection pooling, backups.
- Presigned PUT uploads direct to S3, with post-upload validation.
- Virus scanning (ClamAV or S3-event Lambda).
- Async processing: SQS queue plus worker processes; the UI polls or uses SSE for progress.
- OCR service (for example AWS Textract) for scanned documents and images.
- Authentication, per-user authorisation and tenant isolation.
- IAM roles instead of access keys; KMS-managed encryption; bucket lifecycle rules.
- Observability: structured logs without content, metrics, tracing, LLM cost and latency dashboards.
- Prompt and model versioning, with an evaluation set for regression testing.
- Data retention and PII redaction policy.
- CI/CD, containerisation, rate limits per user.

## 15. AI tool disclosure and personal decisions

Fill this in honestly before submission and copy it into the README.

**AI tools used:** (for example Claude Code for scaffolding and implementation, Claude chat for planning)

**Decisions I made personally:**

- Two-pass design and passing structured fields (not raw text) into the collective pass
- Citing `fieldId`s so the server controls provenance
- Evidence verification and the `verified` flag
- Fact vs interpretation split and the rules enforcing it
- Storage and LLM provider interfaces with local and mock implementations
- S3 key strategy and security controls
- Computing CSV aggregates in code
- Scope cuts (no auth, no OCR, no queue) and why

**Where AI generated code I reviewed and adjusted:** (list specific examples)
