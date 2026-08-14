import { describe, expect, it } from "vitest";
import { loadCurriculum } from "../src/curriculum/loader.js";
import { retrieveCurriculum } from "../src/curriculum/retrieval.js";

describe("retrieveCurriculum", () => {
  const curriculum = loadCurriculum();

  it("returns the relevant curriculum id for a known fractions comparison question", () => {
    const results = retrieveCurriculum("Which is bigger, 3/4 or 2/5?", curriculum, { topK: 3 });
    const ids = results.map((r) => r.item.id);
    expect(ids).toContain("fractions.compare.02");
  });

  it("surfaces both addition items for an addition question, ranked above unrelated topics", () => {
    const results = retrieveCurriculum("How do I add 1/3 and 1/4 together?", curriculum, { topK: 3 });
    const ids = results.map((r) => r.item.id);
    expect(ids).toEqual(expect.arrayContaining(["fractions.add.01", "fractions.add.02"]));
    expect(ids).not.toContain("fractions.visual.01");
  });

  it("ranks the different-denominators item above the same-denominator item when the query says so explicitly", () => {
    const results = retrieveCurriculum(
      "How do I add fractions that have different denominators, like 1/3 and 1/4?",
      curriculum,
      { topK: 3 }
    );
    expect(results[0]?.item.id).toBe("fractions.add.02");
  });

  it("returns nothing for gibberish with no overlap", () => {
    const results = retrieveCurriculum("zzxxqq flibbertigibbet nonsense", curriculum, { topK: 3 });
    expect(results).toHaveLength(0);
  });

  it("falls back to prior context for a vague follow-up message", () => {
    const results = retrieveCurriculum("I still do not understand", curriculum, {
      topK: 3,
      priorContext: "comparing fractions using a common denominator",
    });
    const ids = results.map((r) => r.item.id);
    expect(ids).toContain("fractions.compare.02");
  });

  it("respects topK", () => {
    const results = retrieveCurriculum("compare fractions with common denominator numerator", curriculum, {
      topK: 2,
    });
    expect(results.length).toBeLessThanOrEqual(2);
  });
});
