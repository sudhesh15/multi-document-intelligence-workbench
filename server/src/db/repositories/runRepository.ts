import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";

export type RunStatus = "created" | "analyzing" | "completed" | "failed";

export interface RunRecord {
  id: string;
  prompt: string | null;
  status: RunStatus;
  summary: string | null;
  warningsJson: string | null;
  llmProvider: string | null;
  model: string | null;
  errorMessage: string | null;
  createdAt: string;
  completedAt: string | null;
}

interface RunRow {
  id: string;
  prompt: string | null;
  status: RunStatus;
  summary: string | null;
  warnings_json: string | null;
  llm_provider: string | null;
  model: string | null;
  error_message: string | null;
  created_at: string;
  completed_at: string | null;
}

function toRunRecord(row: RunRow): RunRecord {
  return {
    id: row.id,
    prompt: row.prompt,
    status: row.status,
    summary: row.summary,
    warningsJson: row.warnings_json,
    llmProvider: row.llm_provider,
    model: row.model,
    errorMessage: row.error_message,
    createdAt: row.created_at,
    completedAt: row.completed_at,
  };
}

export class RunRepository {
  constructor(private readonly database: Database.Database) {}

  create(id = randomUUID()): RunRecord {
    this.database
      .prepare("INSERT INTO analysis_runs (id, status) VALUES (?, 'created')")
      .run(id);
    const record = this.getById(id);
    if (!record) throw new Error("Created run could not be read back.");
    return record;
  }

  getById(id: string): RunRecord | null {
    const row = this.database
      .prepare("SELECT * FROM analysis_runs WHERE id = ?")
      .get(id) as RunRow | undefined;
    return row ? toRunRecord(row) : null;
  }

  update(
    id: string,
    update: Partial<
      Pick<
        RunRecord,
        | "prompt"
        | "status"
        | "summary"
        | "warningsJson"
        | "llmProvider"
        | "model"
        | "errorMessage"
        | "completedAt"
      >
    >,
  ): boolean {
    const columns: Record<keyof typeof update, string> = {
      prompt: "prompt",
      status: "status",
      summary: "summary",
      warningsJson: "warnings_json",
      llmProvider: "llm_provider",
      model: "model",
      errorMessage: "error_message",
      completedAt: "completed_at",
    };
    const entries = Object.entries(update) as Array<
      [keyof typeof update, string | null]
    >;
    if (entries.length === 0) return this.getById(id) !== null;
    const assignments = entries
      .map(([key]) => `${columns[key]} = ?`)
      .join(", ");
    const values = entries.map(([, value]) => value);
    const result = this.database
      .prepare(`UPDATE analysis_runs SET ${assignments} WHERE id = ?`)
      .run(...values, id);
    return result.changes > 0;
  }

  delete(id: string): boolean {
    return (
      this.database.prepare("DELETE FROM analysis_runs WHERE id = ?").run(id)
        .changes > 0
    );
  }
}
