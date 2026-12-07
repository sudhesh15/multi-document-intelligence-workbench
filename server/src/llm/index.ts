import type { AppConfig } from "../config.js";
import { AppError } from "../errors.js";
import { AnthropicProvider } from "./AnthropicProvider.js";
import { MockProvider } from "./MockProvider.js";
import type { LLMProvider } from "./LLMProvider.js";

export type {
  LLMProvider,
  LlmDocumentField,
  LlmDocumentInput,
} from "./LLMProvider.js";
export { MockProvider } from "./MockProvider.js";
export { AnthropicProvider } from "./AnthropicProvider.js";

export function createLlmProvider(config: AppConfig): LLMProvider {
  if (config.LLM_PROVIDER === "mock") return new MockProvider();
  if (!config.ANTHROPIC_API_KEY) {
    throw new AppError(
      "LLM_UNAVAILABLE",
      "ANTHROPIC_API_KEY is required for the Anthropic provider.",
      503,
    );
  }
  return new AnthropicProvider({
    apiKey: config.ANTHROPIC_API_KEY,
    model: config.ANTHROPIC_MODEL,
    timeoutMs: config.LLM_TIMEOUT_MS,
  });
}
