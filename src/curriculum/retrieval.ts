import type { CurriculumItem, RetrievedItem } from "../types.js";

const STOPWORDS = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "i", "you", "he", "she", "it",
  "we", "they", "to", "of", "in", "on", "for", "and", "or", "but", "so", "do", "does", "did",
  "not", "with", "this", "that", "what", "why", "how", "can", "could", "would", "should",
  "my", "me", "still", "just", "please", "help", "get", "got", "understand", "think", "know",
]);

// Maps common grade-5 phrasing to the canonical curriculum vocabulary so retrieval isn't
// purely dependent on the learner using textbook terms.
const SYNONYMS: Record<string, string> = {
  top: "numerator",
  "top number": "numerator",
  bottom: "denominator",
  "bottom number": "denominator",
  bigger: "greater",
  larger: "greater",
  smaller: "less",
  half: "benchmark",
  plus: "add",
  sum: "add",
  same: "equal",
  match: "common",
  shrink: "simplify",
  reduce: "simplify",
};

function tokenize(text: string): string[] {
  const lower = text.toLowerCase();
  const normalized = Object.entries(SYNONYMS).reduce(
    (acc, [phrase, canonical]) => acc.split(phrase).join(` ${canonical} `),
    lower
  );
  return normalized
    .replace(/[^a-z0-9/\s]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length > 1 && !STOPWORDS.has(tok));
}

/** True when the message has too few content words to retrieve on its own (e.g. "I still don't understand"). */
export function isVagueFollowUp(message: string): boolean {
  return tokenize(message).length < 2;
}

function scoreItem(queryTokens: string[], item: CurriculumItem): number {
  const titleTokens = new Set(tokenize(item.title));
  const contentTokens = new Set(tokenize(item.content));
  const keywordTokens = new Set(item.keywords.flatMap((k) => tokenize(k)));
  const misconceptionTokens = new Set(
    (item.common_misconceptions ?? []).flatMap((m) => tokenize(m))
  );

  let score = 0;
  for (const token of queryTokens) {
    if (keywordTokens.has(token)) score += 3;
    if (titleTokens.has(token)) score += 2;
    if (misconceptionTokens.has(token)) score += 2;
    if (contentTokens.has(token)) score += 1;
  }
  return score;
}

export interface RetrievalOptions {
  topK?: number;
  /** Prior learner turn text, blended in when the current message is a vague follow-up. */
  priorContext?: string;
}

/**
 * Keyword/hybrid retrieval: tokenizes the query (with light synonym expansion), scores
 * every curriculum item by weighted overlap against its keywords/title/misconceptions/
 * content, and returns the top-K items with score > 0. No embeddings — chosen because the
 * curriculum is small (8 items) and fixed, so exact/near-exact term matching is transparent,
 * fast, and easy to unit test; it would need to become semantic (embeddings) if the
 * curriculum grew to hundreds of items with more varied phrasing.
 */
export function retrieveCurriculum(
  query: string,
  curriculum: CurriculumItem[],
  options: RetrievalOptions = {}
): RetrievedItem[] {
  const topK = options.topK ?? 3;

  let queryTokens = tokenize(query);
  if (isVagueFollowUp(query) && options.priorContext) {
    queryTokens = [...queryTokens, ...tokenize(options.priorContext)];
  }

  if (queryTokens.length === 0) return [];

  const scored = curriculum
    .map((item) => ({ item, score: scoreItem(queryTokens, item) }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return scored.slice(0, topK);
}
