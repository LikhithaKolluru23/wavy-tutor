import { describe, expect, it } from "vitest";
import { loadCurriculum } from "../src/curriculum/loader.js";
import { retrieveCurriculum } from "../src/curriculum/retrieval.js";
import { MockProvider } from "../src/llm/mockProvider.js";
import { respond } from "../src/llm/respond.js";
import { TutorResponseSchema } from "../src/llm/schema.js";

describe("TutorResponseSchema", () => {
  it("accepts a valid contract payload", () => {
    const result = TutorResponseSchema.safeParse({
      tutorMessage: "Let's compare using a common denominator.",
      misconception: "numerator_only_comparison",
      nextQuestion: "What denominator could both 3 and 4 share?",
      confidence: 0.84,
      curriculumCitations: ["fractions.compare.02"],
      safetyFlags: [],
    });
    expect(result.success).toBe(true);
  });

  it("rejects a payload missing required fields", () => {
    const result = TutorResponseSchema.safeParse({ tutorMessage: "hi" });
    expect(result.success).toBe(false);
  });

  it("rejects an out-of-range confidence value", () => {
    const result = TutorResponseSchema.safeParse({
      tutorMessage: "hi",
      misconception: null,
      nextQuestion: "q?",
      confidence: 1.5,
      curriculumCitations: [],
      safetyFlags: [],
    });
    expect(result.success).toBe(false);
  });
});

describe("respond() malformed output handling", () => {
  const curriculum = loadCurriculum();
  const retrieved = retrieveCurriculum("Which is bigger, 3/4 or 2/5?", curriculum, { topK: 3 });

  it("repairs after one malformed response and returns a valid contract", async () => {
    const provider = new MockProvider([
      { type: "raw", value: "this is not json" },
      {
        type: "json",
        value: {
          tutorMessage: "Let's compare using a common denominator.",
          misconception: "numerator_only_comparison",
          nextQuestion: "What denominator could both share?",
          confidence: 0.8,
          curriculumCitations: [retrieved[0].item.id],
          safetyFlags: [],
        },
      },
    ]);

    const result = await respond(provider, [], retrieved, "Which is bigger, 3/4 or 2/5?");
    expect(result.outcome).toBe("repaired");
    expect(TutorResponseSchema.safeParse(result.response).success).toBe(true);
  });

  it("falls back to a safe response when both attempts are malformed", async () => {
    const provider = new MockProvider([
      { type: "raw", value: "still not json" },
      { type: "raw", value: "{ this is broken json" },
    ]);

    const result = await respond(provider, [], retrieved, "Which is bigger, 3/4 or 2/5?");
    expect(result.outcome).toBe("validation_failed");
    expect(TutorResponseSchema.safeParse(result.response).success).toBe(true);
    expect(result.response.confidence).toBe(0);
  });

  it("strips a curriculum citation the model invented that was not retrieved", async () => {
    const provider = new MockProvider([
      {
        type: "json",
        value: {
          tutorMessage: "ok",
          misconception: null,
          nextQuestion: "q?",
          confidence: 0.9,
          curriculumCitations: ["fractions.made.up.99", retrieved[0].item.id],
          safetyFlags: [],
        },
      },
    ]);

    const result = await respond(provider, [], retrieved, "Which is bigger, 3/4 or 2/5?");
    expect(result.response.curriculumCitations).not.toContain("fractions.made.up.99");
    expect(result.response.curriculumCitations).toContain(retrieved[0].item.id);
  });
});
