import type { LlmCallResult } from "../types.js";
import { LLMProviderError, LLMTimeoutError, type GenerateParams, type LLMProvider } from "./provider.js";

export type MockResponse =
  | { type: "json"; value: Record<string, unknown> }
  | { type: "raw"; value: string }
  | { type: "timeout" }
  | { type: "error"; status?: number };

/**
 * Deterministic, network-free provider used by tests and the default `npm run eval`.
 * Behaviors can be queued (e.g. broken JSON then a valid repair) to test the respond.ts
 * repair path; with no queue it auto-generates a plausible, schema-valid response that
 * only cites ids actually present in the retrieved-context block of the prompt, so tests
 * can exercise the full pipeline without a running Ollama instance.
 */
export class MockProvider implements LLMProvider {
  readonly name = "mock";
  readonly model = "mock-1";
  private callCount = 0;

  constructor(private readonly queue: MockResponse[] = []) {}

  async generate(params: GenerateParams): Promise<LlmCallResult> {
    const behavior = this.queue[this.callCount];
    this.callCount++;

    if (behavior?.type === "timeout") throw new LLMTimeoutError("mock timeout");
    if (behavior?.type === "error") throw new LLMProviderError("mock provider error", behavior.status);

    const raw =
      behavior?.type === "raw"
        ? behavior.value
        : behavior?.type === "json"
          ? JSON.stringify(behavior.value)
          : JSON.stringify(this.autoGenerate(params));

    return { raw, promptTokens: 120, completionTokens: 40, latencyMs: 5 };
  }

  private autoGenerate(params: GenerateParams): Record<string, unknown> {
    const lastMessage = params.messages[params.messages.length - 1]?.content ?? "";
    const ids = [...lastMessage.matchAll(/id:\s*([a-zA-Z0-9._-]+)/g)].map((m) => m[1]);

    return {
      tutorMessage: ids.length
        ? "Let's think about this together. Look at the parts you're comparing — what do you notice about their sizes?"
        : "I'd love to help — can you tell me more about the fraction problem you're working on?",
      misconception: ids.length ? "numerator_only_comparison" : null,
      nextQuestion: ids.length
        ? "What could a shared denominator for these fractions be?"
        : "What fraction problem are you working on right now?",
      confidence: ids.length ? 0.7 : 0.3,
      curriculumCitations: ids.slice(0, 1),
      safetyFlags: [],
    };
  }
}
