import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { GenerateParams, LLMProvider } from "../src/llm/provider.js";
import type { LlmCallResult } from "../src/types.js";

/** Records every prompt it was called with, so tests can assert on conversation memory. */
class RecordingProvider implements LLMProvider {
  readonly name = "recording";
  readonly model = "rec-1";
  calls: GenerateParams[] = [];

  async generate(params: GenerateParams): Promise<LlmCallResult> {
    this.calls.push(params);
    return {
      raw: JSON.stringify({
        tutorMessage: `reply-${this.calls.length}`,
        misconception: null,
        nextQuestion: "next?",
        confidence: 0.5,
        curriculumCitations: [],
        safetyFlags: [],
      }),
      latencyMs: 1,
      promptTokens: 10,
      completionTokens: 5,
    };
  }
}

describe("session memory", () => {
  let server: http.Server;
  let baseUrl: string;
  let provider: RecordingProvider;

  beforeAll(async () => {
    provider = new RecordingProvider();
    const app = createApp(provider);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(() => {
    server.close();
  });

  it("carries prior conversation content into a follow-up request's prompt", async () => {
    const createRes = await fetch(`${baseUrl}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const { sessionId } = (await createRes.json()) as { sessionId: string };

    await fetch(`${baseUrl}/api/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Which is bigger, 3/4 or 2/5?" }),
    });

    await fetch(`${baseUrl}/api/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "I still do not understand" }),
    });

    expect(provider.calls).toHaveLength(2);
    const secondCallMessages = provider.calls[1].messages;

    // The first tutor reply ("reply-1") and the learner's original question must both be
    // present in the second call's prompt for the follow-up to be coherent.
    expect(secondCallMessages.some((m) => m.content === "reply-1")).toBe(true);
    expect(secondCallMessages.some((m) => m.content.includes("Which is bigger, 3/4 or 2/5?"))).toBe(true);

    const sessionRes = await fetch(`${baseUrl}/api/sessions/${sessionId}`);
    const sessionData = (await sessionRes.json()) as { messages: Array<{ role: string; content: string }> };
    expect(sessionData.messages).toHaveLength(4);
    expect(sessionData.messages.map((m) => m.role)).toEqual(["learner", "tutor", "learner", "tutor"]);
  });

  it("returns 404 for an unknown session", async () => {
    const res = await fetch(`${baseUrl}/api/sessions/does-not-exist`);
    expect(res.status).toBe(404);
  });
});
