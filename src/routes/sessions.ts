import { type NextFunction, type Request, type Response, Router } from "express";
import { z } from "zod";
import type { LLMProvider } from "../llm/provider.js";
import { estimateCostUsd, recordEvent } from "../observability/events.js";
import { logger, truncate } from "../observability/logger.js";
import { processMessage } from "../pipeline.js";
import { buildContextWindow } from "../session/contextWindow.js";
import {
  addLearnerMessage,
  addTutorMessage,
  createSession,
  getSession,
  listMessages,
} from "../session/sessionStore.js";
import { config } from "../config.js";
import type { TutorResponse } from "../types.js";

const CreateSessionBody = z.object({
  learnerId: z.string().min(1).max(200).optional(),
  locale: z.string().min(2).max(10).optional(),
});

const PostMessageBody = z.object({
  message: z.string().min(1, "message cannot be empty").max(2000, "message is too long"),
});

function asyncHandler(fn: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };
}

function messageRowToApi(row: { id: string; role: string; content: string; tutor_response_json: string | null; created_at: string }) {
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    tutorResponse: row.tutor_response_json ? (JSON.parse(row.tutor_response_json) as TutorResponse) : undefined,
    createdAt: row.created_at,
  };
}

export function createSessionsRouter(provider: LLMProvider): Router {
  const router = Router();

  router.post(
    "/api/sessions",
    asyncHandler(async (req, res) => {
      const parsed = CreateSessionBody.safeParse(req.body ?? {});
      if (!parsed.success) {
        res.status(400).json({ error: "invalid_request", details: parsed.error.flatten() });
        return;
      }
      const session = createSession(parsed.data.learnerId, parsed.data.locale ?? "en");
      logger.info("session_created", { sessionId: session.id });
      res.status(201).json({
        sessionId: session.id,
        locale: session.locale,
        createdAt: session.created_at,
      });
    })
  );

  router.get(
    "/api/sessions/:sessionId",
    asyncHandler(async (req, res) => {
      const session = getSession(req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: "session_not_found" });
        return;
      }
      const messages = listMessages(session.id).map(messageRowToApi);
      res.json({
        sessionId: session.id,
        locale: session.locale,
        createdAt: session.created_at,
        updatedAt: session.updated_at,
        messages,
      });
    })
  );

  router.post(
    "/api/sessions/:sessionId/messages",
    asyncHandler(async (req, res) => {
      const session = getSession(req.params.sessionId);
      if (!session) {
        res.status(404).json({ error: "session_not_found" });
        return;
      }

      const parsedBody = PostMessageBody.safeParse(req.body ?? {});
      if (!parsedBody.success) {
        res.status(400).json({ error: "invalid_request", details: parsedBody.error.flatten() });
        return;
      }
      const learnerMessage = parsedBody.data.message;

      const priorMessages = listMessages(session.id);
      addLearnerMessage(session.id, learnerMessage);

      const priorLearnerText = [...priorMessages].reverse().find((m) => m.role === "learner")?.content;
      const history = buildContextWindow(priorMessages);

      const result = await processMessage(provider, history, priorLearnerText, learnerMessage, config.retrievalTopK);

      addTutorMessage(session.id, result.response);

      const retrievalIds = result.retrieved.map((r) => r.item.id);
      recordEvent({
        sessionId: session.id,
        provider: result.outcome === "safety_blocked" ? "guard" : provider.name,
        model: result.outcome === "safety_blocked" ? "safety-guard-v1" : provider.model,
        latencyMs: result.latencyMs,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
        retrievalIds,
        outcome: result.outcome,
        failureReason: result.failureReason,
      });

      logger.info("message_processed", {
        sessionId: session.id,
        outcome: result.outcome,
        latencyMs: result.latencyMs,
        retrievalIds,
        estimatedCostUsd: estimateCostUsd(provider.name, result.promptTokens, result.completionTokens),
        preview: truncate(learnerMessage),
      });

      res.json(result.response);
    })
  );

  return router;
}
