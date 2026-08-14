import { loadCurriculum } from "./curriculum/loader.js";
import { retrieveCurriculum } from "./curriculum/retrieval.js";
import type { LLMProvider } from "./llm/provider.js";
import { respond } from "./llm/respond.js";
import { evaluateSafety } from "./safety/guard.js";
import type { ChatMessage, EventOutcome, RetrievedItem, TutorResponse } from "./types.js";

export interface ProcessMessageResult {
  response: TutorResponse;
  outcome: EventOutcome;
  retrieved: RetrievedItem[];
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
  failureReason?: string;
}

/**
 * The single implementation of "turn a learner message into a tutor response": safety guard
 * first (never calls the model on a hard match), then retrieval, then respond(). Shared by
 * the HTTP route (routes/sessions.ts) and the eval harness (eval/run-eval.ts) so both are
 * exercising the exact same behavior, not two hand-maintained copies of it.
 */
export async function processMessage(
  provider: LLMProvider,
  history: ChatMessage[],
  priorLearnerText: string | undefined,
  learnerMessage: string,
  topK: number
): Promise<ProcessMessageResult> {
  const guardResult = evaluateSafety(learnerMessage);
  if (guardResult.blocked && guardResult.response) {
    return {
      response: guardResult.response,
      outcome: "safety_blocked",
      retrieved: [],
      latencyMs: 0,
    };
  }

  const curriculum = loadCurriculum();
  const retrieved = retrieveCurriculum(learnerMessage, curriculum, { topK, priorContext: priorLearnerText });
  const result = await respond(provider, history, retrieved, learnerMessage);

  return {
    response: result.response,
    outcome: result.outcome,
    retrieved,
    latencyMs: result.latencyMs,
    promptTokens: result.promptTokens,
    completionTokens: result.completionTokens,
    failureReason: result.failureReason,
  };
}
