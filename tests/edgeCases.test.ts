import { describe, expect, it } from "vitest";
import { intakePipeline } from "../src/core/intakePipeline.ts";
import { rehydrate } from "../src/core/rehydrate.ts";
import { redactPiiStep } from "../src/core/steps/redactPiiStep.ts";

describe("phase 3 edge cases", () => {
  it("indexes multiple CPFs in the same message", async () => {
    const result = await redactPiiStep.invoke(
      "Titular 529.982.247-25 e dependente 390.533.447-05",
    );

    expect(result.sanitizedText).toBe("Titular [CPF_1] e dependente [CPF_2]");
    expect(result.vaultMap).toEqual({
      "[CPF_1]": "529.982.247-25",
      "[CPF_2]": "390.533.447-05",
    });
    expect(result.redactionsCount).toBe(2);
  });

  it("indexes multiple emails in the same message", async () => {
    const result = await redactPiiStep.invoke(
      "Copiar ana@loja.com e bruno@loja.com",
    );

    expect(result.sanitizedText).toBe("Copiar [EMAIL_1] e [EMAIL_2]");
    expect(result.vaultMap).toEqual({
      "[EMAIL_1]": "ana@loja.com",
      "[EMAIL_2]": "bruno@loja.com",
    });
    expect(result.redactionsCount).toBe(2);
  });

  it("keeps an 11-digit CPF distinct from a Brazilian mobile with DDD", async () => {
    const result = await redactPiiStep.invoke(
      "CPF 52998224725 e celular (11) 98765-4321",
    );

    expect(result.sanitizedText).toBe("CPF [CPF_1] e celular [PHONE_1]");
    expect(result.vaultMap).toEqual({
      "[CPF_1]": "52998224725",
      "[PHONE_1]": "(11) 98765-4321",
    });
    expect(result.vaultMap["[CPF_1]"]).not.toBe("(11) 98765-4321");
    expect(Object.values(result.vaultMap)).not.toContain("11987654321");
  });

  it("classifies an 11-digit mobile with DDD as phone when the message identifies it as a phone", async () => {
    const result = await redactPiiStep.invoke("Pode chamar no celular 11987654321");

    expect(result.sanitizedText).toBe("Pode chamar no celular [PHONE_1]");
    expect(result.vaultMap).toEqual({ "[PHONE_1]": "11987654321" });
    expect(result.sanitizedText).not.toContain("[CPF_");
  });

  it("does not classify a spaced mobile with DDD as an 11-digit CPF", async () => {
    const result = await redactPiiStep.invoke(
      "Meu documento e 39053344705, pode ligar em 11 98765-4321",
    );

    expect(result.sanitizedText).toBe(
      "Meu documento e [CPF_1], pode ligar em [PHONE_1]",
    );
    expect(result.vaultMap).toEqual({
      "[CPF_1]": "39053344705",
      "[PHONE_1]": "11 98765-4321",
    });
  });

  it("keeps a labeled 11-digit CPF as CPF even when a bare mobile with DDD is also present", async () => {
    const result = await redactPiiStep.invoke(
      "CPF 52998224725 e whatsapp 11987654321",
    );

    expect(result.sanitizedText).toBe("CPF [CPF_1] e whatsapp [PHONE_1]");
    expect(result.vaultMap).toEqual({
      "[CPF_1]": "52998224725",
      "[PHONE_1]": "11987654321",
    });
  });

  it("redacts PII when punctuation is immediately adjacent", async () => {
    const emailResult = await redactPiiStep.invoke("email: joao@test.com,");
    expect(emailResult.sanitizedText).toBe("email: [EMAIL_1],");
    expect(emailResult.vaultMap).toEqual({ "[EMAIL_1]": "joao@test.com" });

    const cpfResult = await redactPiiStep.invoke("(CPF 123.456.789-00).");
    expect(cpfResult.sanitizedText).toBe("(CPF [CPF_1]).");
    expect(cpfResult.vaultMap).toEqual({ "[CPF_1]": "123.456.789-00" });
  });

  it("returns text unchanged when rehydrate receives an empty vaultMap", () => {
    const text = "Mensagem sem placeholders";
    expect(rehydrate(text, {})).toBe(text);
  });

  it("returns text unchanged when rehydrate receives text without placeholders", () => {
    const text = "Resposta simulada sem dados locais";
    expect(rehydrate(text, { "[CPF_1]": "529.982.247-25" })).toBe(text);
  });

  it("routes to escalate_human when a message mentions both boleto and golpe", async () => {
    const result = await intakePipeline.invoke(
      "Recebi um boleto, mas acho que e golpe",
    );

    expect(result.llmPayload).toBeNull();
    expect(result.audit).toMatchObject({
      action: "escalate_human",
      allowLlm: false,
      priority: "critical",
      matchedRule: "fraud_escalation",
    });
  });
});
