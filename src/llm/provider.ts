import type { ChatMessage, LlmCallResult } from "../types.js";

export class LLMTimeoutError extends Error {
  constructor(message = "LLM provider timed out") {
    super(message);
    this.name = "LLMTimeoutError";
  }
}

export class LLMProviderError extends Error {
  constructor(message: string, public status?: number) {
    super(message);
    this.name = "LLMProviderError";
  }
}

export interface GenerateParams {
  systemPrompt: string;
  messages: ChatMessage[];
}

export interface LLMProvider {
  readonly name: string;
  readonly model: string;
  generate(params: GenerateParams): Promise<LlmCallResult>;
}
