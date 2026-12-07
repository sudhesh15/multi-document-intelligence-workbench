# Multi-Document Intelligence Workbench

A full-stack workspace for reviewing a set of business documents together. Upload PDFs, text files, and CSVs; ask a focused question; then review a structured summary, comparisons, discrepancies, missing information, and extracted values with source evidence.

The project is built as an npm workspaces monorepo with a React/Vite client, an Express/TypeScript server, and a shared Zod schema package. It runs locally with SQLite, local file storage, and a deterministic mock LLM. AWS S3 and Anthropic are optional integrations.

## Quick start

### Requirements

- Node.js 22.12 or newer
- npm 10 or newer

### Install and run

```sh
npm install
cp .env.example .env
npm run dev
```

On Windows PowerShell, create the environment file with:

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

The client is at <http://localhost:5173>. The API listens at <http://localhost:4000>; Vite proxies `/api` requests to it during development. The default configuration uses local storage and the mock provider, so no cloud account or API key is required.

The server loads `.env` at startup. Keep that file local; it is ignored by Git. `.env.example` contains defaults and blank credential placeholders only.

### Useful commands

```sh
npm run build       # compile shared, server, and client packages
npm run lint        # ESLint across the repository
npm run format:check
npm test            # server unit and integration tests
```

### Configuration

| Variable                 | Default             | Purpose                              |
| ------------------------ | ------------------- | ------------------------------------ |
| `PORT`                   | `4000`              | API listen port                      |
| `DATABASE_PATH`          | `./data/app.db`     | SQLite database file                 |
| `STORAGE_DRIVER`         | `local`             | `local` or `s3` file storage         |
| `LOCAL_STORAGE_DIR`      | `./data/storage`    | Local file storage root              |
| `MAX_FILE_SIZE_MB`       | `10`                | Per-file upload limit                |
| `MAX_FILES_PER_RUN`      | `10`                | Maximum files attached to a run      |
| `ALLOWED_EXTENSIONS`     | `pdf,txt,csv`       | Upload extension allowlist           |
| `LLM_PROVIDER`           | `mock`              | `mock` or `anthropic`                |
| `ANTHROPIC_API_KEY`      | empty               | Required for Anthropic               |
| `ANTHROPIC_MODEL`        | `claude-sonnet-5-5` | Anthropic model identifier           |
| `LLM_TIMEOUT_MS`         | `60000`             | Provider request timeout             |
| `LLM_CONCURRENCY`        | `3`                 | Concurrent document extraction limit |
| `MAX_CHARS_PER_DOCUMENT` | `60000`             | Parsed text cap per document         |
| `CHUNK_SIZE_CHARS`       | `12000`             | Pass 1 chunk size                    |
| `CHUNK_OVERLAP_CHARS`    | `500`               | Context overlap between chunks       |
| `MAX_FIELDS_FOR_PASS2`   | `400`               | Maximum fields sent to Pass 2        |

`CORS_ORIGIN` is included as a planned configuration setting, but the current Express app does not install CORS middleware. The development client uses the Vite same-origin proxy.

## Use Anthropic

Set these values in `.env`:

```dotenv
LLM_PROVIDER=anthropic
ANTHROPIC_API_KEY=your-key-here
ANTHROPIC_MODEL=claude-sonnet-5-5
```

Restart the server after changing environment values. The key is read only by the server; do not prefix it with `VITE_` or put it in client code. The provider forces a tool call for each analysis pass, validates output against the shared Zod schema, retries schema-invalid output once for repair, and backs off on rate limits and server errors.

## Use AWS S3

1. Create an S3 bucket in the region you plan to use.
2. Keep **Block all public access** enabled and enable bucket default encryption. The provider also requests SSE-S3 (`AES256`) on each upload.
3. Give the server identity least-privilege access to the bucket object prefix `runs/*`: `s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject`. Use an IAM role where possible; for local development, configure the AWS SDK credential chain, such as environment credentials or a local AWS profile.
4. Set the storage options in `.env`:

```dotenv
STORAGE_DRIVER=s3
AWS_REGION=ap-south-1
S3_BUCKET=your-private-bucket-name
```

The AWS SDK uses its standard credential chain. Never commit credentials or use a public bucket. Switch back to `STORAGE_DRIVER=local` for offline development.

## Architecture

```mermaid
flowchart LR
  Browser[React client] -->|JSON and multipart| API[Express API]
  API --> Upload[Validation and upload service]
  Upload --> Parser[PDF, TXT, CSV parsers]
  Upload --> Store[StorageProvider]
  Store --> Local[Local disk]
  Store --> S3[(Private S3 bucket)]
  API --> Pipeline[Analysis pipeline]
  Pipeline --> Pass1[Pass 1: extract each document]
  Pass1 --> LLM[LLMProvider]
  LLM --> Mock[Deterministic mock]
  LLM --> Claude[Anthropic Messages API]
  Pass1 --> Verify[Evidence verification]
  Verify --> Pass2[Pass 2: compare structured fields]
  Pass2 --> Persist[Repositories]
  Persist --> DB[(SQLite)]
  API --> Browser
```

### Request flow

1. The client creates an analysis run and uploads documents independently. The server validates file size, extension, and content signature, stores bytes, parses text, and returns per-file statuses.
2. Pass 1 fetches and parses each document separately, chunks its located text, and extracts fields with verbatim evidence. Fields are de-duplicated, assigned server-side IDs, and persisted. CSV aggregate fields are computed by the parser.
3. Evidence verification checks that each extracted quote appears in the parsed source text. The verification state is included in the result.
4. Pass 2 receives the user's instruction and structured fields with IDs. It does not receive the raw document text or evidence quotes. It returns a summary, comparison rows, and findings that cite field IDs.
5. The server resolves those IDs to stored documents and evidence, applies result rules, persists the result, and returns a typed response.

### Package map

- `client/` — React interface, typed API client, upload and prompt controls, result tabs, provenance display, and copy formatters.
- `server/src/routes/` — health, run, upload, delete, and analyze endpoints.
- `server/src/validation/` and `server/src/parsers/` — upload validation and PDF, TXT, and CSV parsing.
- `server/src/storage/` — local and S3 implementations behind `StorageProvider`.
- `server/src/pipeline/` — chunk extraction, evidence verification, analysis, and result rules.
- `server/src/llm/` — `LLMProvider`, mock and Anthropic providers, and prompts.
- `server/src/db/` — SQLite schema and repositories.
- `shared/src/schemas.ts` — shared API and LLM Zod schemas and inferred TypeScript types.
- `samples/` — fictional valid and invalid fixtures for manual review.

### Provenance and fact types

Pass 1 fields receive IDs from the server. Pass 2 refers to those IDs rather than supplying its own evidence. The server resolves references to the saved document, field, quote, and location. Quotes are verified against parsed document text; results show unverified markers when a quote does not match. Findings distinguish directly supported `extracted_fact` statements from `ai_interpretation` assessments. Invalid source references and unsupported fact findings are dropped with warnings.

## Assumptions

- The first-run workflow is single-user and local; there is no identity or authorization model.
- Input documents are English-language, text-based business records. Scanned image PDFs are reported as unreadable because OCR is not implemented.
- Display names are user-facing labels only. Object keys use generated identifiers.
- SQLite and local storage are the no-cloud development defaults. S3 and Anthropic require external configuration.
- The mock provider is deliberately deterministic and rule-based for offline use and sample demos; it is not a substitute for semantic review.
- CSV totals are computed from numeric columns by the parser. Other values and interpretations depend on the selected LLM provider.

## Completed functionality

- [x] npm workspaces for the React client, Express server, and shared schema package.
- [x] Strict TypeScript, ESLint, and Prettier configuration.
- [x] SQLite persistence and repository layer.
- [x] Local disk and S3 storage providers.
- [x] PDF, TXT, and CSV upload validation and parsing, including limits and per-file status.
- [x] Chunked two-pass analysis with deterministic mock and Anthropic providers.
- [x] Shared Zod validation for API and model outputs.
- [x] Evidence verification, field ID hydration, and fact/interpretation rules.
- [x] Upload, document list/removal, prompt, results tabs, source evidence, warnings, and Markdown/JSON copy UI.
- [x] Fictional valid and invalid sample documents.
- [x] Unit and integration tests run with the mock provider and without cloud services.

## Known limitations

- No authentication, authorization, or multi-tenancy.
- No OCR; scanned or image-only PDFs are rejected as unreadable.
- Analysis is synchronous; long runs keep the request open.
- SQLite is used for persistence; PostgreSQL migrations and operational backup workflows are not included.
- Uploads use in-memory multipart handling before storage.
- English-oriented labels and canonical field mapping; multilingual extraction is not evaluated.
- The mock provider uses regex extraction and fixed comparison rules. It does not perform general language understanding.
- The UI shows default upload hints (PDF/TXT/CSV, 10 MB, 10 files); the server remains authoritative if its limits are changed.
- The API does not currently configure Helmet or CORS middleware. Deploy behind a same-origin proxy or add an explicit production CORS/security-header policy before exposing it.
- Local files are not encrypted by this application. S3 encryption and public-access settings must be configured and verified on the bucket.

## Security considerations

- Extension allowlisting is combined with file-signature and NUL-byte checks; client MIME types are ignored. The server enforces byte size and file count.
- Generated run/document IDs form storage keys; uploaded file names are sanitized for display and are not used as paths.
- S3 uploads request SSE-S3, but bucket privacy, public-access blocking, and least-privilege IAM are deployment responsibilities.
- `.env` is ignored by Git; `.env.example` has placeholders, not credentials. Do not commit real API or AWS keys.
- Upload and analyze endpoints have in-memory rate limits. They are not per-user quotas and reset with the server process.
- The Express error handler returns generic messages for unexpected failures. Application logs do not include document text or prompts.
- Document content is treated as untrusted input in the extraction prompt. Pass 1 output is schema-validated and its evidence is checked server-side. The UI renders generated text as text, not HTML.
- Helmet and CORS policy middleware are not currently installed. Add and configure them before a cross-origin or public deployment.

## Sample documents and expected output

All records are fictional and describe Brightwave Logistics. Upload the four files in `samples/`, then run this instruction:

> Identify inconsistencies between the application form and supporting documents.

The sample set deliberately differs on:

1. Company name: “Brightwave Logistics Pvt Ltd” versus “Brightwave Logistic Private Limited”.
2. Registered address: 14 MG Road versus 41 Residency Road.
3. Licence expiry: 2027-03-31 versus 2025-06-30.
4. Revenue: INR 48,000,000, INR 42,500,000, and CSV-computed credits of INR 36,500,000.

The licence number and incorporation date match between the application and licence. The application includes director and GST details that are absent from the supporting files. The mock provider reports missing values by document, so its missing-information tab may include other fields that are present in only some documents. Every comparison or finding should show source documents and evidence where applicable.

Invalid fixtures in `samples/invalid/` exercise corrupt PDF, empty file, binary content mislabeled as TXT, and a valid PDF with no extractable text. A `.docx` upload is unsupported, and a file larger than the configured size limit is rejected at the request boundary.

## AI tools and authorship disclosure

**AI tools used:** OpenAI Codex assisted with implementation, debugging, documentation, and review during this build. The checked-in engineering plan and technical specification were used as the implementation requirements.

**Project decisions recorded in the specification:** two-pass processing; sending structured fields rather than raw documents to Pass 2; server-owned field IDs for provenance; evidence verification; fact/interpretation labels; provider interfaces; generated storage keys; parser-computed CSV aggregates; and deferring authentication, OCR, and background jobs. The repository does not record which of these decisions were personally originated by the project author. The author should review and accurately attribute this list before submission.

**AI-generated code reviewed and adjusted during implementation:** the mock and Anthropic providers, extraction and result rules, upload/storage integrations, the client workflow and results components, sample fixtures, and the final documentation. The text-based PDF fixture was adjusted after the end-to-end parser run showed that its original text positioning did not preserve line boundaries.
