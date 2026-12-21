import { describe, expect, it } from "vitest";
import {
  isIntakeResult,
  readJsonResponse,
} from "../app/playground/intakeResult.ts";

const validResult = {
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
  latencyMs: 0.42,
  security: {
    markupStripped: false,
    invisibleCharsStripped: false,
    placeholdersNeutralized: false,
    injectionBlocked: false,
    secretsRedacted: false,
  },
};

describe("playground intake guards", () => {
  it("accepts a well-formed intake result", () => {
    expect(isIntakeResult(validResult)).toBe(true);
    expect(
      isIntakeResult({
        ...validResult,
        llmPayload: null,
      }),
    ).toBe(true);
  });

  it("rejects malformed payloads and non-string vault values", () => {
    expect(isIntakeResult(null)).toBe(false);
    expect(
      isIntakeResult({
        ...validResult,
        localVault: { vaultMap: { "[CPF_1]": 12 } },
      }),
    ).toBe(false);
    expect(
      isIntakeResult({
        ...validResult,
        audit: { ...validResult.audit, action: "ship_it" },
      }),
    ).toBe(false);
  });

  it("rejects non-JSON API responses", async () => {
    const response = new Response("<html>nope</html>", {
      status: 500,
      headers: { "content-type": "text/html" },
    });

    await expect(readJsonResponse(response)).rejects.toThrow("invalid-json");
  });
});
