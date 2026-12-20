import { describe, expect, it } from "vitest";
import { intakePipeline } from "../src/core/intakePipeline.ts";
import { rehydrate } from "../src/core/rehydrate.ts";
import { redactPiiStep } from "../src/core/steps/redactPiiStep.ts";
import { sanitizeTracePayload } from "../src/observability/tracing.ts";

const SECRETS = {
  openai: "sk-abcdefghijklmnopqrstuvwxyz123456",
  stripe: "sk_live_51H7exampleTokenValue99",
  github: "ghp_abcdefghijklmnopqrstuvwxyz1234",
  githubPat: "github_pat_11AAAAAAA0abcdefghijklmnopqrstuv",
  bearer: "Bearer abcdefghijklmnopqrstuvwxyz1234",
  jwt: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signaturevalue",
} as const;

describe("technical secret redaction", () => {
  it("redacts API keys, tokens, bearer credentials, and JWTs into the vault", async () => {
    const input = [
      `openai ${SECRETS.openai}`,
      `stripe ${SECRETS.stripe}`,
      `github ${SECRETS.github}`,
      `pat ${SECRETS.githubPat}`,
      `auth ${SECRETS.bearer}`,
      `jwt ${SECRETS.jwt}`,
    ].join(" | ");

    const redacted = await redactPiiStep.invoke(input);
    const result = await intakePipeline.invoke(
      `Preciso de ajuda com a integracao. ${input}`,
    );

    for (const value of Object.values(SECRETS)) {
      expect(redacted.sanitizedText).not.toContain(value);
      expect(JSON.stringify(result.llmPayload)).not.toContain(value);
    }

    expect(redacted.sanitizedText).toContain("[API_KEY_");
    expect(redacted.sanitizedText).toContain("[TOKEN_");
    expect(redacted.sanitizedText).toContain("[JWT_1]");
    expect(Object.values(result.localVault.vaultMap)).toEqual(
      expect.arrayContaining(Object.values(SECRETS)),
    );
  });

  it("keeps secrets out of the sanitized LangSmith payload", async () => {
    const result = await intakePipeline.invoke(
      `Please check this key ${SECRETS.openai} and token ${SECRETS.github}`,
    );
    const traced = sanitizeTracePayload({
      message: `Please check this key ${SECRETS.openai}`,
      ...result,
    });
    const serialized = JSON.stringify(traced);

    expect(serialized).not.toContain(SECRETS.openai);
    expect(serialized).not.toContain(SECRETS.github);
    expect(traced).not.toHaveProperty("localVault");
  });

  it("rehydrates secret placeholders on the server", async () => {
    const redacted = await redactPiiStep.invoke(`key ${SECRETS.openai}`);
    expect(rehydrate(redacted.sanitizedText, redacted.vaultMap)).toBe(
      `key ${SECRETS.openai}`,
    );
  });

  it("redacts a 10,000-char secret-like string in under 50ms", async () => {
    const adversarial = `sk-${"a".repeat(9_997)}`;
    const started = performance.now();
    await redactPiiStep.invoke(adversarial.slice(0, 10_000));
    expect(performance.now() - started).toBeLessThan(50);
  });
});
