import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startServer, type GuardrailServer } from "../src/server.ts";

let server: GuardrailServer;
let baseUrl: string;

beforeAll(async () => {
  server = await startServer(0);
  baseUrl = `http://127.0.0.1:${server.port}`;
});

afterAll(async () => {
  await server.close();
});

describe("GET /api/health", () => {
  it("returns 200 with status ok", async () => {
    const response = await fetch(`${baseUrl}/api/health`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});

describe("POST /api/intake", () => {
  it("runs the pipeline and returns the intake contract with CORS headers", async () => {
    const response = await fetch(`${baseUrl}/api/intake`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "Preciso da segunda via do boleto. CPF 390.533.447-05",
      }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    expect(body).toEqual({
      llmPayload: {
        sanitizedText: "Preciso da segunda via do boleto. CPF [CPF_1]",
        queue: "billing",
      },
      localVault: {
        vaultMap: { "[CPF_1]": "390.533.447-05" },
      },
      audit: {
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        redactionsCount: 1,
        matchedRule: "route_billing",
        detectedLocale: "pt",
      },
    });
  });

  it("returns 400 when message is missing", async () => {
    const response = await fetch(`${baseUrl}/api/intake`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(400);
    expect(body.error).toEqual(expect.stringMatching(/message/i));
  });

  it("returns 400 when message is not a string", async () => {
    const response = await fetch(`${baseUrl}/api/intake`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: 42 }),
    });
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(400);
    expect(body.error).toEqual(expect.stringMatching(/message/i));
  });
});

describe("POST /api/rehydrate", () => {
  it("restores placeholders and returns rehydratedText", async () => {
    const response = await fetch(`${baseUrl}/api/rehydrate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "We sent the invoice to [EMAIL_1]",
        vaultMap: { "[EMAIL_1]": "ana@loja.com" },
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      rehydratedText: "We sent the invoice to ana@loja.com",
    });
  });

  it("returns 400 when text or vaultMap is invalid", async () => {
    const response = await fetch(`${baseUrl}/api/rehydrate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: 10,
        vaultMap: { "[EMAIL_1]": "ana@loja.com" },
      }),
    });
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(400);
    expect(typeof body.error).toBe("string");
    expect(body.error.length).toBeGreaterThan(0);
  });
});
