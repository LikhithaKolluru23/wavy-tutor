import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { CurriculumItem } from "../types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const CurriculumItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  content: z.string().min(1),
  keywords: z.array(z.string()),
  common_misconceptions: z.array(z.string()).optional(),
});

const CurriculumFileSchema = z.array(CurriculumItemSchema);

let cached: CurriculumItem[] | null = null;

/**
 * Loads and validates the curriculum dataset once per process. Failing fast
 * here (rather than at first request) means a corrupt dataset is a startup
 * error, not a confusing runtime failure mid-conversation.
 */
export function loadCurriculum(): CurriculumItem[] {
  if (cached) return cached;

  const filePath = path.resolve(__dirname, "..", "..", "data", "eduwave_fraction_curriculum.json");
  const raw = fs.readFileSync(filePath, "utf-8");
  const parsed = CurriculumFileSchema.parse(JSON.parse(raw));

  const ids = new Set<string>();
  for (const item of parsed) {
    if (ids.has(item.id)) {
      throw new Error(`Duplicate curriculum id detected: ${item.id}`);
    }
    ids.add(item.id);
  }

  cached = parsed;
  return cached;
}

export function getCurriculumById(id: string): CurriculumItem | undefined {
  return loadCurriculum().find((item) => item.id === id);
}
