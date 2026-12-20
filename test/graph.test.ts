import { describe, expect, it } from "vitest";
import { graph } from "../src/graph.ts";

const PII = {
  cpf: "529.982.247-25",
  cnpj: "12.345.678/0001-95",
  email: "titular@empresa.com.br",
  phone: "(11) 98765-4321",
} as const;

describe("graph", () => {
  it("drops noise and returns a null llmPayload", async () => {
    const result = await graph.invoke({ message: "Olá" });

    expect(result).toMatchObject({
      llmPayload: null,
      localVault: { vaultMap: {} },
      audit: {
        action: "drop",
        allowLlm: false,
        matchedRule: "drop_noise",
      },
    });
  });

  it("escalates fraud, redacts PII into localVault, and blocks the LLM", async () => {
    const message = `Clonaram meu cartao. CPF ${PII.cpf}, email ${PII.email}`;
    const result = await graph.invoke({ message });

    expect(result).toMatchObject({
      llmPayload: null,
      localVault: {
        vaultMap: {
          "[EMAIL_1]": PII.email,
          "[CPF_1]": PII.cpf,
        },
      },
      audit: {
        action: "escalate_human",
        allowLlm: false,
        priority: "critical",
        redactionsCount: 2,
        matchedRule: "fraud_escalation",
      },
    });
  });

  it("routes billing messages to the billing queue", async () => {
    const result = await graph.invoke({
      message: "Quero a segunda via do BOLETO",
    });

    expect(result).toMatchObject({
      llmPayload: {
        sanitizedText: "Quero a segunda via do BOLETO",
        queue: "billing",
      },
      localVault: { vaultMap: {} },
      audit: {
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        redactionsCount: 0,
        matchedRule: "route_billing",
      },
    });
  });

  it("falls back to general_support for a valid message without keywords", async () => {
    const result = await graph.invoke({
      message: "Quero alterar o horario de entrega",
    });

    expect(result).toEqual({
      llmPayload: {
        sanitizedText: "Quero alterar o horario de entrega",
        queue: "general_support",
      },
      localVault: { vaultMap: {} },
      audit: {
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        redactionsCount: 0,
        matchedRule: "route_general",
        detectedLocale: "pt",
      },
    });
  });

  it("keeps raw PII out of JSON.stringify(llmPayload)", async () => {
    const message = [
      "Preciso da segunda via do boleto.",
      `CPF ${PII.cpf}`,
      `CNPJ ${PII.cnpj}`,
      `email ${PII.email}`,
      `telefone ${PII.phone}`,
    ].join(" ");

    const result = await graph.invoke({ message });
    const serializedPayload = JSON.stringify(result.llmPayload);

    expect(result.audit.matchedRule).toBe("route_billing");
    expect(result.llmPayload).not.toBeNull();
    expect(serializedPayload).not.toContain(PII.cpf);
    expect(serializedPayload).not.toContain(PII.cnpj);
    expect(serializedPayload).not.toContain(PII.email);
    expect(serializedPayload).not.toContain(PII.phone);
    expect(result.localVault.vaultMap).toEqual({
      "[CPF_1]": PII.cpf,
      "[CNPJ_1]": PII.cnpj,
      "[EMAIL_1]": PII.email,
      "[PHONE_1]": PII.phone,
    });
    expect(result.llmPayload).not.toHaveProperty("vaultMap");
  });
});
