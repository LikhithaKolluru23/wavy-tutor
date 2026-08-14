import type { ChatMessage, EventOutcome, RetrievedItem, TutorResponse } from "../types.js";
import { buildPrompt, buildRepairPrompt } from "./promptBuilder.js";
import type { LLMProvider } from "./provider.js";
import { TutorResponseSchema } from "./schema.js";

export interface RespondResult {
  response: TutorResponse;
  outcome: EventOutcome;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
  failureReason?: string;
}

function fallbackResponse(safetyFlags: string[] = []): TutorResponse {
  return {
    tutorMessage:
      "I'm having trouble thinking that through right now. Let's try again in a moment — in the meantime, can you tell me what you already know about this fraction problem?",
    misconception: null,
    nextQuestion: "What have you tried so far?",
    confidence: 0,
    curriculumCitations: [],
    safetyFlags,
  };
}

// Some local models wrap JSON in markdown fences despite instructions; strip those defensively.
function extractJsonBlock(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  return (fenced ? fenced[1] : raw).trim();
}

function parseTutorResponse(
  raw: string
): { success: true; data: TutorResponse } | { success: false; error: string } {
  let json: unknown;
  try {
    json = JSON.parse(extractJsonBlock(raw));
  } catch {
    return { success: false, error: "Response was not valid JSON" };
  }
  const result = TutorResponseSchema.safeParse(json);
  if (!result.success) {
    return { success: false, error: result.error.message };
  }
  return { success: true, data: result.data };
}

function clampCitationsToRetrieved(citations: string[], retrievedIds: Set<string>): string[] {
  return citations.filter((id) => retrievedIds.has(id));
}

// Heuristic blend of the model's self-reported confidence and how strong the retrieval
// match was. Not a calibrated probability — see README "confidence score" section.
function blendConfidence(modelConfidence: number, topRetrievalScore: number): number {
  const retrievalConfidence = Math.min(topRetrievalScore / 6, 1);
  const blended = 0.6 * modelConfidence + 0.4 * retrievalConfidence;
  return Math.round(Math.min(Math.max(blended, 0), 1) * 100) / 100;
}

/**
 * Orchestrates a single tutoring turn: build prompt -> call provider -> validate ->
 * one repair retry on schema failure -> strip any citation the model invented that
 * wasn't in the retrieved set -> blend confidence. Any provider failure (timeout,
 * network, non-2xx) short-circuits to a safe fallback response rather than throwing,
 * so the route handler never has to turn an LLM failure into a 500.
 */
export async function respond(
  provider: LLMProvider,
  history: ChatMessage[],
  retrieved: RetrievedItem[],
  learnerMessage: string
): Promise<RespondResult> {
  const retrievedIds = new Set(retrieved.map((r) => r.item.id));
  const topScore = retrieved[0]?.score ?? 0;
  const { systemPrompt, messages } = buildPrompt(history, retrieved, learnerMessage);

  let attemptMessages = messages;
  let totalLatency = 0;
  let promptTokens: number | undefined;
  let completionTokens: number | undefined;

  for (let attempt = 0; attempt < 2; attempt++) {
    let callResult;
    try {
      callResult = await provider.generate({ systemPrompt, messages: attemptMessages });
    } catch (err) {
      const reason = err instanceof Error ? err.message : "Unknown provider error";
      return {
        response: fallbackResponse(["provider_unavailable"]),
        outcome: "provider_error",
        latencyMs: totalLatency,
        failureReason: reason,
      };
    }

    totalLatency += callResult.latencyMs;
    promptTokens = callResult.promptTokens;
    completionTokens = callResult.completionTokens;

    const parsed = parseTutorResponse(callResult.raw);
    if (parsed.success) {
      const citations = clampCitationsToRetrieved(parsed.data.curriculumCitations, retrievedIds);
      const confidence = blendConfidence(parsed.data.confidence, topScore);
      return {
        response: { ...parsed.data, curriculumCitations: citations, confidence },
        outcome: attempt === 0 ? "ok" : "repaired",
        latencyMs: totalLatency,
        promptTokens,
        completionTokens,
      };
    }

    if (attempt === 0) {
      attemptMessages = [
        ...messages,
        { role: "tutor", content: callResult.raw },
        buildRepairPrompt(callResult.raw, parsed.error),
      ];
      continue;
    }

    return {
      response: fallbackResponse(["invalid_model_output"]),
      outcome: "validation_failed",
      latencyMs: totalLatency,
      promptTokens,
      completionTokens,
      failureReason: parsed.error,
    };
  }

  // Unreachable — loop always returns on both branches above.
  return { response: fallbackResponse(["invalid_model_output"]), outcome: "validation_failed", latencyMs: totalLatency };
}
