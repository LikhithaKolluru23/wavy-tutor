import crypto from "node:crypto";
import { getDb } from "../db/index.js";
import type { EventOutcome } from "../types.js";

// USD per 1K tokens. Local Ollama inference has zero marginal API cost — the entries below
// document what this WOULD cost against a representative hosted provider, so the "estimated
// cost" field stays meaningful if a hosted provider is swapped in later. Update to the
// provider's published pricing when that swap happens.
const PRICING_PER_1K_TOKENS: Record<string, { input: number; output: number }> = {
  ollama: { input: 0, output: 0 },
  "hosted-reference-gpt4o-mini": { input: 0.00015, output: 0.0006 },
};

export function estimateCostUsd(
  provider: string,
  promptTokens: number | undefined,
  completionTokens: number | undefined
): number {
  const pricing = PRICING_PER_1K_TOKENS[provider] ?? PRICING_PER_1K_TOKENS.ollama;
  const inputCost = ((promptTokens ?? 0) / 1000) * pricing.input;
  const outputCost = ((completionTokens ?? 0) / 1000) * pricing.output;
  return Math.round((inputCost + outputCost) * 1_000_000) / 1_000_000;
}

export interface RecordEventParams {
  sessionId: string;
  messageId?: string;
  provider: string;
  model: string;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
  retrievalIds: string[];
  outcome: EventOutcome;
  failureReason?: string;
}

/** Persists one observability row per learner-message processing attempt. */
export function recordEvent(params: RecordEventParams): void {
  const cost = estimateCostUsd(params.provider, params.promptTokens, params.completionTokens);
  getDb()
    .prepare(
      `INSERT INTO events
        (id, session_id, message_id, provider, model, latency_ms, prompt_tokens, completion_tokens,
         estimated_cost_usd, retrieval_ids, outcome, failure_reason, created_at)
       VALUES
        (@id, @session_id, @message_id, @provider, @model, @latency_ms, @prompt_tokens, @completion_tokens,
         @estimated_cost_usd, @retrieval_ids, @outcome, @failure_reason, @created_at)`
    )
    .run({
      id: crypto.randomUUID(),
      session_id: params.sessionId,
      message_id: params.messageId ?? null,
      provider: params.provider,
      model: params.model,
      latency_ms: params.latencyMs,
      prompt_tokens: params.promptTokens ?? null,
      completion_tokens: params.completionTokens ?? null,
      estimated_cost_usd: cost,
      retrieval_ids: JSON.stringify(params.retrievalIds),
      outcome: params.outcome,
      failure_reason: params.failureReason ?? null,
      created_at: new Date().toISOString(),
    });
}
