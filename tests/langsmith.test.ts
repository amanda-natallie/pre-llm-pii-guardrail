import { describe, expect, it } from "vitest";
import {
  createSafeTracingConfig,
  sanitizeTracePayload,
} from "../src/observability/tracing.ts";

const rawMessage = "Meu CPF e 529.982.247-25 e o email e ana@loja.com";
const intakeResult = {
  llmPayload: {
    sanitizedText: "Meu CPF e [CPF_1] e o email e [EMAIL_1]",
    queue: "general_support" as const,
  },
  localVault: {
    vaultMap: {
      "[CPF_1]": "529.982.247-25",
      "[EMAIL_1]": "ana@loja.com",
    },
  },
  audit: {
    action: "allow_llm" as const,
    allowLlm: true,
    priority: "normal" as const,
    redactionsCount: 2,
    matchedRule: "route_general" as const,
    detectedLocale: "pt" as const,
  },
};

describe("PII-safe LangSmith tracing", () => {
  it("never traces the raw message or vault values", () => {
    const sanitized = sanitizeTracePayload({
      message: rawMessage,
      ...intakeResult,
    });
    const serialized = JSON.stringify(sanitized);

    expect(serialized).not.toContain(rawMessage);
    expect(serialized).not.toContain("529.982.247-25");
    expect(serialized).not.toContain("ana@loja.com");
    expect(sanitized).not.toHaveProperty("message");
    expect(sanitized).not.toHaveProperty("localVault");
    expect(sanitized.audit).toEqual(intakeResult.audit);
    expect(sanitized.llmPayload).toEqual(intakeResult.llmPayload);
  });

  it("builds a tracing config that only exposes safe metadata", () => {
    const config = createSafeTracingConfig({
      message: rawMessage,
      result: intakeResult,
      tags: ["intake", "guardrail"],
    });
    const serialized = JSON.stringify(config);

    expect(serialized).not.toContain(rawMessage);
    expect(serialized).not.toContain("529.982.247-25");
    expect(serialized).not.toContain("ana@loja.com");
    expect(config.metadata.audit).toEqual(intakeResult.audit);
    expect(config.metadata.llmPayload).toEqual(intakeResult.llmPayload);
    expect(config.tags).toEqual(["intake", "guardrail"]);
  });
});
