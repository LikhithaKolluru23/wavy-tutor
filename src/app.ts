import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type NextFunction, type Request, type Response } from "express";
import type { LLMProvider } from "./llm/provider.js";
import { logger } from "./observability/logger.js";
import { createHealthRouter } from "./routes/health.js";
import { createSessionsRouter } from "./routes/sessions.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Builds the Express app given an LLMProvider. Separated from server.ts (which does the
 * process-level bootstrapping: config/DB/curriculum checks, port binding, warmup) so tests
 * can mount the exact same app with a MockProvider instead of hitting a real server process.
 */
export function createApp(provider: LLMProvider): express.Express {
  const app = express();
  app.use(express.json({ limit: "100kb" }));
  app.use(express.static(path.join(__dirname, "..", "public")));

  app.use(createHealthRouter());
  app.use(createSessionsRouter(provider));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({ error: "not_found" });
  });

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    logger.error("unhandled_request_error", {
      path: req.path,
      method: req.method,
      message: err instanceof Error ? err.message : String(err),
    });
    res.status(500).json({
      error: "internal_error",
      message: "Something went wrong on our end. Please try again.",
    });
  });

  return app;
}
