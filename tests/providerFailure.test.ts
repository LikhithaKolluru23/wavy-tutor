import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { MockProvider } from "../src/llm/mockProvider.js";

describe("provider failure handling", () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    const provider = new MockProvider([{ type: "error", status: 500 }]);
    const app = createApp(provider);
    server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  afterAll(() => {
    server.close();
  });

  it("returns a controlled 200 fallback response instead of a crash when the provider errors", async () => {
    const createRes = await fetch(`${baseUrl}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const { sessionId } = (await createRes.json()) as { sessionId: string };

    const res = await fetch(`${baseUrl}/api/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "How do I add 1/3 and 1/4?" }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { safetyFlags: string[]; tutorMessage: string; confidence: number };
    expect(body.safetyFlags).toContain("provider_unavailable");
    expect(typeof body.tutorMessage).toBe("string");
    expect(body.tutorMessage.length).toBeGreaterThan(0);
  });

  it("returns a controlled 404 (not a crash) for a message to a nonexistent session", async () => {
    const res = await fetch(`${baseUrl}/api/sessions/nonexistent/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "hi" }),
    });
    expect(res.status).toBe(404);
  });

  it("returns a controlled 400 for an invalid request body", async () => {
    const createRes = await fetch(`${baseUrl}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const { sessionId } = (await createRes.json()) as { sessionId: string };

    const res = await fetch(`${baseUrl}/api/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "" }),
    });
    expect(res.status).toBe(400);
  });
});
