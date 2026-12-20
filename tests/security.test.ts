import { describe, expect, it } from "vitest";
import { InputValidationError } from "../src/core/errors.ts";
import { intakePipeline } from "../src/core/intakePipeline.ts";
import { rehydrate } from "../src/core/rehydrate.ts";
import { sanitizeInput } from "../src/security/input.ts";
import { redactPiiStep } from "../src/core/steps/redactPiiStep.ts";

describe("engine security", () => {
  it("rejects oversized input with a typed validation error", async () => {
    const oversized = "a".repeat(10_001);

    await expect(intakePipeline.invoke(oversized)).rejects.toBeInstanceOf(
      InputValidationError,
    );
  });

  it("strips null bytes and dangerous control characters while keeping accents", () => {
    const sanitized = sanitizeInput("Olá\0 mundo\u0007 café");

    expect(sanitized).toBe("Olá mundo café");
    expect(sanitized).not.toContain("\0");
  });

  it("redacts a 10,000-char adversarial string in under 50ms", async () => {
    const adversarial = `${"a".repeat(5_000)}@${"a".repeat(4_999)}`;
    const started = performance.now();
    await redactPiiStep.invoke(adversarial);
    const elapsed = performance.now() - started;

    expect(adversarial.length).toBe(10_000);
    expect(elapsed).toBeLessThan(50);
  });

  it("rehydrates with own keys only and treats replacement tokens as plain text", () => {
    const vaultMap = Object.create(null) as Record<string, string>;
    vaultMap["[EMAIL_1]"] = "ana@loja.com $& $' $`";
    vaultMap["__proto__"] = "polluted";
    vaultMap["constructor"] = "also-polluted";

    const restored = rehydrate("Send to [EMAIL_1]", vaultMap);

    expect(restored).toBe("Send to ana@loja.com $& $' $`");
    expect(Object.prototype).not.toHaveProperty("polluted");
    expect(rehydrate("keep __proto__ and constructor", vaultMap)).toBe(
      "keep __proto__ and constructor",
    );
  });

  it("treats XSS payloads as inert plain text", async () => {
    const payload = `<script>alert(1)</script> email ana@loja.com"><img src=x onerror=alert(1)>`;
    const redacted = await redactPiiStep.invoke(payload);
    const routed = await intakePipeline.invoke(
      `Please review <script>alert(1)</script> and contact ana@loja.com`,
    );

    expect(redacted.sanitizedText).toContain("<script>alert(1)</script>");
    expect(redacted.sanitizedText).toContain("[EMAIL_1]");
    expect(redacted.vaultMap["[EMAIL_1]"]).toBe("ana@loja.com");
    expect(routed.llmPayload?.sanitizedText).toContain(
      "<script>alert(1)</script>",
    );
    expect(JSON.stringify(routed.llmPayload)).not.toContain("ana@loja.com");
  });
});
