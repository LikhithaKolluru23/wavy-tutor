import { createApp } from "./app.js";
import { config } from "./config.js";
import { getDb } from "./db/index.js";
import { loadCurriculum } from "./curriculum/loader.js";
import { OllamaProvider } from "./llm/ollamaProvider.js";
import { logger } from "./observability/logger.js";

// Fail fast and loud at boot if the DB or curriculum dataset can't load, rather than
// letting the first request discover it.
getDb();
loadCurriculum();

const provider = new OllamaProvider(
  config.ollamaModel,
  config.ollamaBaseUrl,
  config.ollamaTimeoutMs
);

const app = createApp(provider);

app.listen(config.port, () => {
  logger.info("server_started", { port: config.port, model: config.ollamaModel });
  // Fire-and-forget: don't block startup on it, but get the model loaded into Ollama's
  // memory as soon as possible so the first real learner isn't the one paying for it.
  provider.warmup().then(({ ok, durationMs }) => {
    logger.info("provider_warmup", { ok, durationMs });
  });
});
