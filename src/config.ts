import fs from "node:fs";
import path from "node:path";

/**
 * Minimal .env loader (no dependency). Only sets a key if it isn't already
 * present in process.env, so real environment variables always win over the
 * file — matters for CI/containers where secrets are injected, not committed.
 */
function loadDotEnv(filePath: string): void {
  if (!fs.existsSync(filePath)) return;
  const raw = fs.readFileSync(filePath, "utf-8");
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

loadDotEnv(path.resolve(process.cwd(), ".env"));

interface Config {
  port: number;
  ollamaBaseUrl: string;
  ollamaModel: string;
  ollamaTimeoutMs: number;
  dbPath: string;
  retrievalTopK: number;
}

function required(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (value === undefined) {
    throw new Error(
      `Missing required environment variable: ${name}. Copy .env.example to .env and set it.`
    );
  }
  return value;
}

function parseIntEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed)) {
    throw new Error(`Environment variable ${name} must be an integer, got "${raw}"`);
  }
  return parsed;
}

// OLLAMA_BASE_URL / OLLAMA_MODEL / DB_PATH have no fallback on purpose: their absence means
// the deployment environment is misconfigured (missing .env), and we want a clear startup
// failure rather than silently guessing at a model name or DB location.
export function loadConfig(): Config {
  return {
    port: parseIntEnv("PORT", 3000),
    ollamaBaseUrl: required("OLLAMA_BASE_URL"),
    ollamaModel: required("OLLAMA_MODEL"),
    ollamaTimeoutMs: parseIntEnv("OLLAMA_TIMEOUT_MS", 45000),
    dbPath: required("DB_PATH"),
    retrievalTopK: parseIntEnv("RETRIEVAL_TOP_K", 3),
  };
}

export const config: Config = loadConfig();
