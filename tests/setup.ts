// Runs before any test file imports app code, so config.ts sees these values instead of
// requiring a real .env. DB_PATH=":memory:" gives each test file its own isolated SQLite DB.
process.env.OLLAMA_BASE_URL ??= "http://localhost:11434";
process.env.OLLAMA_MODEL ??= "llama3.1";
process.env.DB_PATH ??= ":memory:";
process.env.PORT ??= "0";
process.env.RETRIEVAL_TOP_K ??= "3";
process.env.OLLAMA_TIMEOUT_MS ??= "45000";
