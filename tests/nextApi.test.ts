import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { flushCallbacks } = vi.hoisted(() => ({
  flushCallbacks: vi.fn(async () => undefined),
}));

vi.mock("@langchain/core/callbacks/promises", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@langchain/core/callbacks/promises")
  >();
  return {
    ...actual,
    awaitAllCallbacks: flushCallbacks,
  };
});

import { GET as getHealth } from "../app/api/health/route.ts";
import { POST as postIntake } from "../app/api/intake/route.ts";
import { POST as postRehydrate } from "../app/api/rehydrate/route.ts";
import { intakePipeline } from "../src/core/intakePipeline.ts";
import { resetRateLimiterForTests } from "../src/security/http/rateLimit.ts";

const SECRET = "super-secret-langsmith-key";
const RAW_MESSAGE =
  "Preciso da segunda via do boleto. CPF 390.533.447-05 e email ana@loja.com";

function jsonRequest(
  url: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": headers["x-forwarded-for"] ?? "203.0.113.10",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function expectSecurityHeaders(response: Response): void {
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("x-frame-options")).toBe("DENY");
  expect(response.headers.get("referrer-policy")).toBe(
    "strict-origin-when-cross-origin",
  );
  expect(response.headers.get("permissions-policy")).toBe(
    "camera=(), microphone=(), geolocation=()",
  );
  expect(response.headers.get("cross-origin-opener-policy")).toBe("same-origin");
  const csp = response.headers.get("content-security-policy") ?? "";
  expect(csp.length).toBeGreaterThan(0);
  expect(csp).not.toContain("unsafe-eval");
  expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
}

beforeEach(() => {
  resetRateLimiterForTests();
  delete process.env.LANGSMITH_API_KEY;
  delete process.env.LANGSMITH_TRACING;
  delete process.env.LANGCHAIN_TRACING_V2;
  delete process.env.ALLOWED_ORIGINS;
});

afterEach(() => {
  vi.restoreAllMocks();
  delete process.env.LANGSMITH_API_KEY;
  delete process.env.LANGSMITH_TRACING;
  delete process.env.LANGCHAIN_TRACING_V2;
  delete process.env.ALLOWED_ORIGINS;
});

describe("GET /api/health", () => {
  it("returns 200 with status, tracing flag, and security headers", async () => {
    const response = await getHealth(
      new Request("http://localhost/api/health", {
        headers: { "x-forwarded-for": "203.0.113.11" },
      }),
    );
    const body = (await response.json()) as {
      status: string;
      tracingEnabled: boolean;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      status: "ok",
      tracingEnabled: false,
    });
    expectSecurityHeaders(response);
  });

  it("treats placeholder LangSmith keys as tracing disabled", async () => {
    process.env.LANGSMITH_API_KEY = "<YOUR_LANGSMITH_API_KEY>";
    process.env.LANGSMITH_TRACING = "true";

    const response = await getHealth(
      new Request("http://localhost/api/health", {
        headers: { "x-forwarded-for": "203.0.113.14" },
      }),
    );

    expect(await response.json()).toEqual({
      status: "ok",
      tracingEnabled: false,
    });
  });

  it("never exposes LANGSMITH_API_KEY or other secrets", async () => {
    process.env.LANGSMITH_API_KEY = SECRET;
    process.env.LANGSMITH_TRACING = "true";

    const response = await getHealth(
      new Request("http://localhost/api/health", {
        headers: { "x-forwarded-for": "203.0.113.12" },
      }),
    );
    const serialized = JSON.stringify(await response.json());

    expect(serialized).not.toContain(SECRET);
    expect(serialized).not.toContain("LANGSMITH_API_KEY");
    expect(serialized).toContain('"tracingEnabled":true');
  });
});

describe("POST /api/intake", () => {
  it("returns the intake contract with Cache-Control no-store", async () => {
    const response = await postIntake(
      jsonRequest("http://localhost/api/intake", { message: RAW_MESSAGE }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expectSecurityHeaders(response);
    expect(body).toMatchObject({
      llmPayload: {
        sanitizedText:
          "Preciso da segunda via do boleto. CPF [CPF_1] e email [EMAIL_1]",
        queue: "billing",
      },
      localVault: {
        vaultMap: {
          "[CPF_1]": "390.533.447-05",
          "[EMAIL_1]": "ana@loja.com",
        },
      },
      audit: {
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        redactionsCount: 2,
        matchedRule: "route_billing",
        detectedLocale: "pt",
      },
    });
    expect(body.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("rejects intake requests that are not application/json", async () => {
    const response = await postIntake(
      new Request("http://localhost/api/intake", {
        method: "POST",
        headers: {
          "content-type": "text/plain",
          "x-forwarded-for": "203.0.113.41",
        },
        body: "Preciso de ajuda",
      }),
    );

    expect(response.status).toBe(400);
  });

  it("returns 400 for invalid JSON", async () => {
    const response = await postIntake(
      jsonRequest("http://localhost/api/intake", "{not-json"),
    );

    expect(response.status).toBe(400);
  });

  it("returns 400 when message fails Zod validation", async () => {
    const missing = await postIntake(
      jsonRequest("http://localhost/api/intake", {}),
    );
    const wrongType = await postIntake(
      jsonRequest("http://localhost/api/intake", { message: 42 }),
    );
    const tooLong = await postIntake(
      jsonRequest("http://localhost/api/intake", {
        message: "a".repeat(10_001),
      }),
    );

    expect(missing.status).toBe(400);
    expect(wrongType.status).toBe(400);
    expect(tooLong.status).toBe(400);
  });

  it("returns 413 when the request body exceeds 32KB", async () => {
    const response = await postIntake(
      jsonRequest("http://localhost/api/intake", {
        message: "a".repeat(40_000),
      }),
    );

    expect(response.status).toBe(413);
  });

  it("handles XSS payloads as JSON data without reflecting HTML", async () => {
    const xss = `<script>alert(1)</script> Preciso de ajuda com o pedido`;
    const response = await postIntake(
      jsonRequest("http://localhost/api/intake", { message: xss }),
    );
    const text = await response.text();
    const body = JSON.parse(text) as {
      llmPayload: { sanitizedText: string } | null;
    };

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toMatch(/application\/json/);
    expect(text.trim().startsWith("<")).toBe(false);
    expect(body.llmPayload?.sanitizedText).not.toContain("<script>");
    expect(body.llmPayload?.sanitizedText).toContain("Preciso de ajuda com o pedido");
  });

  it("degrades gracefully when LANGSMITH_API_KEY is unset", async () => {
    const response = await postIntake(
      jsonRequest("http://localhost/api/intake", {
        message: "Quero alterar o horario de entrega",
      }),
    );

    expect(response.status).toBe(200);
    expect(JSON.stringify(await response.json())).not.toContain("LANGSMITH");
  });

  it("invokes the pipeline with a PII-safe tracing config and flushes callbacks", async () => {
    process.env.LANGSMITH_API_KEY = SECRET;
    process.env.LANGSMITH_TRACING = "true";

    const invokeSpy = vi.spyOn(intakePipeline, "invoke");
    flushCallbacks.mockClear();

    const response = await postIntake(
      jsonRequest("http://localhost/api/intake", { message: RAW_MESSAGE }),
    );
    const serializedConfig = JSON.stringify(invokeSpy.mock.calls[0]?.[1] ?? {});

    expect(response.status).toBe(200);
    expect(invokeSpy).toHaveBeenCalled();
    expect(serializedConfig).not.toContain(RAW_MESSAGE);
    expect(serializedConfig).not.toContain("390.533.447-05");
    expect(serializedConfig).not.toContain("ana@loja.com");
    expect(serializedConfig).not.toContain(SECRET);
    expect(flushCallbacks).toHaveBeenCalled();
  });

  it("treats LANGCHAIN_TRACING_V2 as a tracing enable flag", async () => {
    process.env.LANGSMITH_API_KEY = SECRET;
    process.env.LANGCHAIN_TRACING_V2 = "true";

    const response = await getHealth(
      new Request("http://localhost/api/health", {
        headers: { "x-forwarded-for": "203.0.113.13" },
      }),
    );

    expect(await response.json()).toEqual({
      status: "ok",
      tracingEnabled: true,
    });
    delete process.env.LANGCHAIN_TRACING_V2;
  });
});

describe("POST /api/rehydrate", () => {
  it("returns rehydratedText with Cache-Control no-store", async () => {
    const response = await postRehydrate(
      jsonRequest("http://localhost/api/rehydrate", {
        text: "We sent the invoice to [EMAIL_1]",
        vaultMap: { "[EMAIL_1]": "ana@loja.com" },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      rehydratedText: "We sent the invoice to ana@loja.com",
    });
  });

  it("rejects invalid vault maps, oversized text, and prototype keys", async () => {
    const tooLong = await postRehydrate(
      jsonRequest("http://localhost/api/rehydrate", {
        text: "a".repeat(10_001),
        vaultMap: {},
      }),
    );
    const tooMany = await postRehydrate(
      jsonRequest("http://localhost/api/rehydrate", {
        text: "ok",
        vaultMap: Object.fromEntries(
          Array.from({ length: 101 }, (_, index) => [
            `[EMAIL_${index + 1}]`,
            "ana@loja.com",
          ]),
        ),
      }),
    );
    const badKey = await postRehydrate(
      jsonRequest("http://localhost/api/rehydrate", {
        text: "ok",
        vaultMap: { email: "ana@loja.com" },
      }),
    );
    const proto = await postRehydrate(
      jsonRequest(
        "http://localhost/api/rehydrate",
        '{"text":"ok","vaultMap":{"__proto__":"polluted"}}',
      ),
    );
    const ctor = await postRehydrate(
      jsonRequest("http://localhost/api/rehydrate", {
        text: "ok",
        vaultMap: { constructor: "polluted" },
      }),
    );

    expect(tooLong.status).toBe(400);
    expect(tooMany.status).toBe(400);
    expect(badKey.status).toBe(400);
    expect(proto.status).toBe(400);
    expect(ctor.status).toBe(400);
  });
});

describe("rate limiting, CORS, and security headers", () => {
  it("returns 429 with Retry-After after the per-IP sliding window is exceeded", async () => {
    const ip = "203.0.113.99";
    let last = new Response(null, { status: 500 });

    for (let index = 0; index < 61; index += 1) {
      last = await postIntake(
        jsonRequest(
          "http://localhost/api/intake",
          { message: "Quero alterar o horario de entrega" },
          { "x-forwarded-for": ip },
        ),
      );
    }

    expect(last.status).toBe(429);
    expect(last.headers.get("retry-after")).toBeTruthy();
  });

  it("does not rate-limit GET /api/health probes", async () => {
    const ip = "203.0.113.77";
    let last = new Response(null, { status: 500 });

    for (let index = 0; index < 61; index += 1) {
      last = await getHealth(
        new Request("http://localhost/api/health", {
          headers: { "x-forwarded-for": ip },
        }),
      );
    }

    expect(last.status).toBe(200);
  });

  it("uses an origin allowlist and never pairs wildcard CORS with credentials", async () => {
    process.env.ALLOWED_ORIGINS = "https://playground.example";

    const allowed = await getHealth(
      new Request("http://localhost/api/health", {
        headers: {
          origin: "https://playground.example",
          "x-forwarded-for": "203.0.113.21",
        },
      }),
    );
    const denied = await getHealth(
      new Request("http://localhost/api/health", {
        headers: {
          origin: "https://evil.example",
          "x-forwarded-for": "203.0.113.22",
        },
      }),
    );
    const sameOriginDefault = await getHealth(
      new Request("http://localhost/api/health", {
        headers: { "x-forwarded-for": "203.0.113.23" },
      }),
    );

    expect(allowed.headers.get("access-control-allow-origin")).toBe(
      "https://playground.example",
    );
    expect(denied.headers.get("access-control-allow-origin")).not.toBe(
      "https://evil.example",
    );
    expect(denied.headers.get("access-control-allow-origin")).not.toBe("*");
    expect(sameOriginDefault.headers.get("access-control-allow-origin")).not.toBe(
      "*",
    );
    expect(allowed.headers.get("access-control-allow-credentials")).not.toBe(
      "true",
    );
  });

  it("collapses oversized forwarded IP values into one rate-limit bucket", async () => {
    let last = new Response(null, { status: 500 });

    for (let index = 0; index < 61; index += 1) {
      last = await postIntake(
        jsonRequest(
          "http://localhost/api/intake",
          { message: "Quero alterar o horario de entrega" },
          { "x-forwarded-for": `${index}-${"9".repeat(80)}` },
        ),
      );
    }

    expect(last.status).toBe(429);
  });

  it("ignores a wildcard ALLOWED_ORIGINS value", async () => {
    process.env.ALLOWED_ORIGINS = "*";

    const response = await getHealth(
      new Request("http://localhost/api/health", {
        headers: {
          origin: "https://evil.example",
          "x-forwarded-for": "203.0.113.24",
        },
      }),
    );

    expect(response.headers.get("access-control-allow-origin")).not.toBe("*");
    expect(response.headers.get("access-control-allow-origin")).not.toBe(
      "https://evil.example",
    );
  });
});
