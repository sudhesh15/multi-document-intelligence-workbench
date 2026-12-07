import { z } from "zod";

const emptyToUndefined = (value: unknown) => (value === "" ? undefined : value);

const configSchema = z
  .object({
    PORT: z.coerce.number().int().positive().default(4000),
    CORS_ORIGIN: z.string().url().default("http://localhost:5173"),
    DATABASE_PATH: z.string().min(1).default("./data/app.db"),
    MAX_FILE_SIZE_MB: z.coerce.number().positive().default(10),
    MAX_FILES_PER_RUN: z.coerce.number().int().positive().default(10),
    ALLOWED_EXTENSIONS: z
      .string()
      .default("pdf,txt,csv")
      .transform((value) =>
        value
          .split(",")
          .map((extension) => extension.trim().toLowerCase())
          .filter(Boolean),
      ),
    STORAGE_DRIVER: z.enum(["s3", "local"]).default("local"),
    LOCAL_STORAGE_DIR: z.string().min(1).default("./data/storage"),
    AWS_REGION: z.string().min(1).default("ap-south-1"),
    S3_BUCKET: z.preprocess(emptyToUndefined, z.string().min(1).optional()),
    AWS_ACCESS_KEY_ID: z.preprocess(emptyToUndefined, z.string().optional()),
    AWS_SECRET_ACCESS_KEY: z.preprocess(
      emptyToUndefined,
      z.string().optional(),
    ),
    LLM_PROVIDER: z.enum(["anthropic", "mock"]).default("mock"),
    ANTHROPIC_API_KEY: z.preprocess(emptyToUndefined, z.string().optional()),
    ANTHROPIC_MODEL: z.string().min(1).default("claude-sonnet-5-5"),
    LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(60_000),
    LLM_CONCURRENCY: z.coerce.number().int().positive().default(3),
    MAX_CHARS_PER_DOCUMENT: z.coerce.number().int().positive().default(60_000),
    CHUNK_SIZE_CHARS: z.coerce.number().int().positive().default(12_000),
    CHUNK_OVERLAP_CHARS: z.coerce.number().int().nonnegative().default(500),
    MAX_FIELDS_FOR_PASS2: z.coerce.number().int().positive().default(400),
  })
  .superRefine((config, context) => {
    if (config.STORAGE_DRIVER === "s3" && !config.S3_BUCKET) {
      context.addIssue({
        code: "custom",
        path: ["S3_BUCKET"],
        message: "S3_BUCKET is required when STORAGE_DRIVER=s3",
      });
    }

    if (config.LLM_PROVIDER === "anthropic" && !config.ANTHROPIC_API_KEY) {
      context.addIssue({
        code: "custom",
        path: ["ANTHROPIC_API_KEY"],
        message: "ANTHROPIC_API_KEY is required when LLM_PROVIDER=anthropic",
      });
    }

    if (config.CHUNK_OVERLAP_CHARS >= config.CHUNK_SIZE_CHARS) {
      context.addIssue({
        code: "custom",
        path: ["CHUNK_OVERLAP_CHARS"],
        message: "CHUNK_OVERLAP_CHARS must be smaller than CHUNK_SIZE_CHARS",
      });
    }

    if (config.ALLOWED_EXTENSIONS.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["ALLOWED_EXTENSIONS"],
        message: "At least one allowed extension is required",
      });
    }
  });

export type AppConfig = z.infer<typeof configSchema>;

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env,
): AppConfig {
  const result = configSchema.safeParse(environment);

  if (!result.success) {
    const details = result.error.issues
      .map(
        (issue) => `${issue.path.join(".") || "environment"}: ${issue.message}`,
      )
      .join("; ");
    throw new Error(`Invalid server configuration: ${details}`);
  }

  return result.data;
}
