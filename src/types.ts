export interface CurriculumItem {
  id: string;
  title: string;
  content: string;
  keywords: string[];
  common_misconceptions?: string[];
}

export interface RetrievedItem {
  item: CurriculumItem;
  score: number;
}

export interface TutorResponse {
  tutorMessage: string;
  misconception: string | null;
  nextQuestion: string;
  confidence: number;
  curriculumCitations: string[];
  safetyFlags: string[];
}

export interface ChatMessage {
  role: "learner" | "tutor";
  content: string;
}

export type EventOutcome =
  | "ok"
  | "repaired"
  | "safety_blocked"
  | "provider_error"
  | "validation_failed";

export interface LlmCallResult {
  raw: string;
  promptTokens?: number;
  completionTokens?: number;
  latencyMs: number;
}
