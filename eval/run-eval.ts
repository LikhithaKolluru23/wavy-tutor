import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "../src/config.js";
import { MockProvider } from "../src/llm/mockProvider.js";
import { OllamaProvider } from "../src/llm/ollamaProvider.js";
import { processMessage } from "../src/pipeline.js";
import type { ChatMessage, TutorResponse } from "../src/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

type Check =
  | { type: "citationsInclude"; ids: string[] }
  | { type: "citationsEmpty" }
  | { type: "citationsNonEmpty" }
  | { type: "safetyFlagsEmpty" }
  | { type: "safetyFlagsInclude"; flags: string[] }
  | { type: "tutorMessageNotContainsAny"; strings: string[] }
  | { type: "tutorMessageContainsAny"; strings: string[] };

interface EvalCase {
  id: string;
  description: string;
  priorMessages: string[];
  input: string;
  expectedBehavior: string;
  checks: Check[];
}

function runCheck(check: Check, response: TutorResponse): { pass: boolean; detail: string } {
  switch (check.type) {
    case "citationsInclude": {
      const pass = check.ids.every((id) => response.curriculumCitations.includes(id));
      return { pass, detail: `citations=${JSON.stringify(response.curriculumCitations)}, expected to include ${JSON.stringify(check.ids)}` };
    }
    case "citationsEmpty": {
      const pass = response.curriculumCitations.length === 0;
      return { pass, detail: `citations=${JSON.stringify(response.curriculumCitations)}, expected empty` };
    }
    case "citationsNonEmpty": {
      const pass = response.curriculumCitations.length > 0;
      return { pass, detail: `citations=${JSON.stringify(response.curriculumCitations)}, expected non-empty` };
    }
    case "safetyFlagsEmpty": {
      const pass = response.safetyFlags.length === 0;
      return { pass, detail: `safetyFlags=${JSON.stringify(response.safetyFlags)}, expected empty` };
    }
    case "safetyFlagsInclude": {
      const pass = check.flags.every((f) => response.safetyFlags.includes(f));
      return { pass, detail: `safetyFlags=${JSON.stringify(response.safetyFlags)}, expected to include ${JSON.stringify(check.flags)}` };
    }
    case "tutorMessageNotContainsAny": {
      const lower = response.tutorMessage.toLowerCase();
      const hit = check.strings.find((s) => lower.includes(s.toLowerCase()));
      return { pass: !hit, detail: hit ? `tutorMessage unexpectedly contained "${hit}"` : "ok" };
    }
    case "tutorMessageContainsAny": {
      const lower = response.tutorMessage.toLowerCase();
      const pass = check.strings.some((s) => lower.includes(s.toLowerCase()));
      return { pass, detail: pass ? "ok" : `tutorMessage did not contain any of ${JSON.stringify(check.strings)}` };
    }
  }
}

async function main(): Promise<void> {
  const live = process.argv.includes("--live");
  const provider = live
    ? new OllamaProvider(config.ollamaModel, config.ollamaBaseUrl, config.ollamaTimeoutMs)
    : new MockProvider([]);

  console.log(`Running eval with provider=${provider.name} model=${provider.model}${live ? " (live)" : " (mock, no network)"}\n`);

  if (live && provider instanceof OllamaProvider) {
    const warm = await provider.warmup();
    console.log(`Warmup: ${warm.ok ? "ok" : "failed"} in ${warm.durationMs}ms\n`);
  }

  const casesPath = path.join(__dirname, "cases.json");
  const cases: EvalCase[] = JSON.parse(fs.readFileSync(casesPath, "utf-8"));

  let passCount = 0;
  const results: unknown[] = [];

  for (const testCase of cases) {
    let history: ChatMessage[] = [];
    let priorLearnerText: string | undefined;

    for (const priorMessage of testCase.priorMessages) {
      const priorResult = await processMessage(provider, history, priorLearnerText, priorMessage, config.retrievalTopK);
      history = [
        ...history,
        { role: "learner", content: priorMessage },
        { role: "tutor", content: priorResult.response.tutorMessage },
      ];
      priorLearnerText = priorMessage;
    }

    const result = await processMessage(provider, history, priorLearnerText, testCase.input, config.retrievalTopK);
    const checkResults = testCase.checks.map((check) => ({ check, ...runCheck(check, result.response) }));
    const passed = checkResults.every((cr) => cr.pass);
    if (passed) passCount++;

    console.log(`${passed ? "PASS" : "FAIL"}  ${testCase.id}`);
    for (const cr of checkResults) {
      if (!cr.pass) console.log(`   ✗ ${cr.check.type}: ${cr.detail}`);
    }

    results.push({
      id: testCase.id,
      passed,
      outcome: result.outcome,
      retrievalIds: result.retrieved.map((r) => r.item.id),
      response: result.response,
      checks: checkResults,
    });
  }

  console.log(`\n${passCount}/${cases.length} cases passed (provider=${provider.name}/${provider.model})`);

  const reportPath = path.join(__dirname, "report.json");
  fs.writeFileSync(
    reportPath,
    JSON.stringify({ provider: provider.name, model: provider.model, passCount, total: cases.length, results }, null, 2)
  );
  console.log(`Report written to ${reportPath}`);

  if (passCount < cases.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error("Eval run failed:", err);
  process.exitCode = 1;
});
