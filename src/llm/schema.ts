import { z } from "zod";

export const TutorResponseSchema = z.object({
  tutorMessage: z.string().min(1),
  misconception: z.string().nullable(),
  nextQuestion: z.string().min(1),
  confidence: z.number().min(0).max(1),
  curriculumCitations: z.array(z.string()),
  safetyFlags: z.array(z.string()),
});

export type TutorResponseParsed = z.infer<typeof TutorResponseSchema>;
