import { Router } from "express";
import { getDb } from "../db/index.js";
import { loadCurriculum } from "../curriculum/loader.js";
import { config } from "../config.js";

export function createHealthRouter(): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    let dbOk = true;
    try {
      getDb().prepare("SELECT 1").get();
    } catch {
      dbOk = false;
    }

    let curriculumCount = 0;
    let curriculumOk = true;
    try {
      curriculumCount = loadCurriculum().length;
    } catch {
      curriculumOk = false;
    }

    const healthy = dbOk && curriculumOk;
    res.status(healthy ? 200 : 503).json({
      status: healthy ? "ok" : "degraded",
      db: dbOk ? "ok" : "unreachable",
      curriculum: curriculumOk ? "ok" : "failed_to_load",
      curriculumItems: curriculumCount,
      provider: "ollama",
      model: config.ollamaModel,
    });
  });

  return router;
}
