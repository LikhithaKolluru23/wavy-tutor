import type { ChatMessage } from "../types.js";
import type { MessageRow } from "./sessionStore.js";

const DEFAULT_WINDOW_SIZE = 8;

/**
 * Builds a bounded recent-turn window for the prompt: the last N messages, oldest first,
 * tutor turns represented by their tutorMessage text (not the full JSON envelope) so the
 * model reads a natural dialogue.
 *
 * Tradeoff for very long conversations: this simple windowing drops older context once a
 * session exceeds N turns, which is fine for a single tutoring topic but would lose earlier
 * misconceptions/progress in a long multi-topic session. At scale the fix is a running
 * summary (re-generated every K turns, or on session resume) prepended ahead of the raw
 * recent window, plus retrieval over past messages by topic — not just a bigger window,
 * since local-model context is finite and latency/cost grow with prompt size regardless.
 */
export function buildContextWindow(
  messages: MessageRow[],
  windowSize = DEFAULT_WINDOW_SIZE
): ChatMessage[] {
  const recent = messages.slice(-windowSize);
  return recent.map((row) => ({
    role: row.role,
    content: row.content,
  }));
}
