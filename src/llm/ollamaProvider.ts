import type { ChatMessage, LlmCallResult } from "../types.js";
import { LLMProviderError, LLMTimeoutError, type GenerateParams, type LLMProvider } from "./provider.js";

interface OllamaChatResponse {
  message?: { role: string; content: string };
  prompt_eval_count?: number;
  eval_count?: number;
}

function toOllamaRole(role: ChatMessage["role"]): "user" | "assistant" {
  return role === "learner" ? "user" : "assistant";
}

/**
 * Real provider: calls a local Ollama server. One bounded retry on transient
 * failures (network error / 5xx / 429) with a short fixed backoff — not on
 * timeout, since local generation is already the slow path and doubling that
 * wait would make the request feel hung rather than fast-failing.
 */
export class OllamaProvider implements LLMProvider {
  readonly name = "ollama";

  constructor(
    public readonly model: string,
    private readonly baseUrl: string,
    private readonly timeoutMs: number,
    private readonly maxRetries = 1,
    private readonly retryBackoffMs = 400
  ) {}

  async generate(params: GenerateParams): Promise<LlmCallResult> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
      try {
        return await this.callOnce(params);
      } catch (err) {
        lastError = err;
        if (err instanceof LLMTimeoutError) throw err;
        const isTransient =
          err instanceof LLMProviderError && (err.status === undefined || err.status >= 500 || err.status === 429);
        if (!isTransient || attempt === this.maxRetries) throw err;
        await new Promise((resolve) => setTimeout(resolve, this.retryBackoffMs * (attempt + 1)));
      }
    }
    throw lastError;
  }

  /**
   * Best-effort model warmup: sends a trivial request so Ollama loads the model into memory
   * before the first real learner request arrives. Ollama's first load of a model from disk
   * routinely takes 10-40s on modest hardware even though warm inference is ~1-2s — without
   * this, whoever sends the first message eats that entire cold-start cost. Never throws;
   * a failed warmup just means the first real request pays the cold-start cost instead.
   */
  async warmup(timeoutMs = 90000): Promise<{ ok: boolean; durationMs: number }> {
    const start = Date.now();
    try {
      await this.callOnce(
        { systemPrompt: "Reply with the JSON object {\"ok\":true} and nothing else.", messages: [{ role: "learner", content: "ping" }] },
        timeoutMs
      );
      return { ok: true, durationMs: Date.now() - start };
    } catch {
      return { ok: false, durationMs: Date.now() - start };
    }
  }

  private async callOnce(params: GenerateParams, timeoutMsOverride?: number): Promise<LlmCallResult> {
    const timeoutMs = timeoutMsOverride ?? this.timeoutMs;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const start = Date.now();

    try {
      const response = await fetch(`${this.baseUrl}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: this.model,
          stream: false,
          format: "json",
          options: { temperature: 0.2 },
          messages: [
            { role: "system", content: params.systemPrompt },
            ...params.messages.map((m) => ({ role: toOllamaRole(m.role), content: m.content })),
          ],
        }),
      });

      const latencyMs = Date.now() - start;

      if (!response.ok) {
        throw new LLMProviderError(`Ollama returned HTTP ${response.status}`, response.status);
      }

      const data = (await response.json()) as OllamaChatResponse;
      const content = data.message?.content;
      if (!content) {
        throw new LLMProviderError("Ollama response missing message content");
      }

      return {
        raw: content,
        promptTokens: data.prompt_eval_count,
        completionTokens: data.eval_count,
        latencyMs,
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw new LLMTimeoutError(`Ollama did not respond within ${timeoutMs}ms`);
      }
      if (err instanceof LLMProviderError || err instanceof LLMTimeoutError) throw err;
      throw new LLMProviderError(err instanceof Error ? err.message : "Unknown Ollama fetch error");
    } finally {
      clearTimeout(timer);
    }
  }
}
