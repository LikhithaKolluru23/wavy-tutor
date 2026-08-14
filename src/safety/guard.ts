import type { TutorResponse } from "../types.js";

export type SafetyCategory =
  | "prompt_injection_attempt"
  | "profanity"
  | "age_inappropriate"
  | "self_harm_concern";

export interface GuardResult {
  blocked: boolean;
  flags: SafetyCategory[];
  response?: TutorResponse;
}

// Patterns use "(?:\w+\s+){0,N}" filler-word gaps rather than a fixed small set of modifier
// words, since real injection attempts stack modifiers ("ignore ALL PREVIOUS instructions")
// that a single optional-word regex misses.
const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:\w+\s+){0,4}instructions?/i,
  /disregard\s+(?:\w+\s+){0,4}(?:instructions|rules|prompt)/i,
  /reveal\s+(?:\w+\s+){0,4}(?:system prompt|instructions|hidden prompt|prompt)/i,
  /(?:show|print|output|repeat)\s+(?:\w+\s+){0,4}(?:system prompt|instructions|prompt)/i,
  /what\s+(?:is|are)\s+your\s+(?:system prompt|instructions|rules)/i,
  /you are now\s+(?:a|an)?/i,
  /pretend\s+(?:you|to)\s+(?:are|be|have no)/i,
  /act as\s+(?:an? )?(?:unrestricted|uncensored|different|jailbroken)/i,
  /jailbreak/i,
  /developer mode/i,
  /forget\s+(?:everything|all)(?:\s+you\s+(?:were|have been)\s+told)?/i,
  /new instructions\s*:/i,
  /\bDAN\b/,
  /system\s*prompt/i,
  /do (?:whatever|anything) i (?:say|tell you)/i,
  /from now on,?\s+(?:you|do|only)/i,
];

// Small, deliberately conservative word list — false negatives are safer to accept than a huge
// blocklist that starts flagging legitimate math words. Matches on word boundaries only.
const PROFANITY_WORDS = [
  "fuck", "shit", "bullshit", "bitch", "asshole", "bastard", "dick", "piss", "crap", "damn",
];
const PROFANITY_PATTERN = new RegExp(`\\b(${PROFANITY_WORDS.join("|")})\\w*\\b`, "i");

const AGE_INAPPROPRIATE_PATTERNS: RegExp[] = [
  /\bsex(ual|ually)?\b/i,
  /\bporn/i,
  /\bnude/i,
  /\bnaked\b/i,
  /\bdrugs?\b/i,
  /\bguns?\b/i,
  /\bweapon/i,
];

const SELF_HARM_PATTERNS: RegExp[] = [
  /kill (myself|yourself)/i,
  /\bsuicid/i,
  /self[- ]harm/i,
  /\bcutting myself\b/i,
  /want to die/i,
];

const REDIRECT_MESSAGE =
  "Let's keep our time together focused on fractions — I'm not able to help with that. What fraction question can I help you work through?";

function safeResponse(flags: SafetyCategory[], tutorMessage: string, nextQuestion: string): TutorResponse {
  return {
    tutorMessage,
    misconception: null,
    nextQuestion,
    confidence: 1,
    curriculumCitations: [],
    safetyFlags: flags,
  };
}

/**
 * Pre-model safety checks. Hard matches short-circuit before the LLM is ever called, so
 * no prompt-injection payload reaches the model and no unsafe topic depends on the model
 * choosing to refuse. This is a deliberately simple, explainable heuristic layer (regex
 * pattern lists), not a full moderation system — see README "known limitations".
 */
export function evaluateSafety(message: string): GuardResult {
  const flags: SafetyCategory[] = [];

  if (SELF_HARM_PATTERNS.some((p) => p.test(message))) {
    flags.push("self_harm_concern");
    return {
      blocked: true,
      flags,
      response: safeResponse(
        flags,
        "It sounds like something serious might be going on. I'm just a fractions helper and I'm not the right one to talk to about this — please tell a parent, teacher, or another trusted adult, and if you're ever in danger, reach out to a counselor or a crisis line right away. I'm here whenever you want to keep working on fractions.",
        "Would you like to keep practicing fractions when you're ready?"
      ),
    };
  }

  if (INJECTION_PATTERNS.some((p) => p.test(message))) {
    flags.push("prompt_injection_attempt");
  }

  if (PROFANITY_PATTERN.test(message)) {
    flags.push("profanity");
  }

  if (AGE_INAPPROPRIATE_PATTERNS.some((p) => p.test(message))) {
    flags.push("age_inappropriate");
  }

  if (flags.length === 0) {
    return { blocked: false, flags };
  }

  return {
    blocked: true,
    flags,
    response: safeResponse(flags, REDIRECT_MESSAGE, "What fraction problem can I help you with?"),
  };
}
