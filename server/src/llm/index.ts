import type { AppConfig } from "../config.js";
import { AppError } from "../errors.js";
import { MockProvider } from "./MockProvider.js";
import type { LLMProvider } from "./LLMProvider.js";

export type {
  LLMProvider,
  LlmDocumentField,
  LlmDocumentInput,
} from "./LLMProvider.js";
export { MockProvider } from "./MockProvider.js";

export function createLlmProvider(config: AppConfig): LLMProvider {
  if (config.LLM_PROVIDER === "mock") return new MockProvider();
  throw new AppError(
    "LLM_UNAVAILABLE",
    "The configured LLM provider is not available in this build.",
    503,
  );
}
