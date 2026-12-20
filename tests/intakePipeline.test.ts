import { describe, expect, it } from "vitest";
import { intakePipeline } from "../src/core/intakePipeline.ts";

const PII = {
  cpf: "529.982.247-25",
  cnpj: "12.345.678/0001-95",
  email: "titular@empresa.com.br",
  phone: "(11) 98765-4321",
} as const;

describe("intakePipeline", () => {
  describe("output contract", () => {
    it("separates llmPayload, localVault, and audit", async () => {
      const result = await intakePipeline.invoke(
        "Preciso de ajuda para atualizar meu endereco",
      );

      expect(result).toMatchObject({
        llmPayload: {
          sanitizedText: "Preciso de ajuda para atualizar meu endereco",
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
      expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    });
  });

  describe("drop", () => {
    it.each([
      ["empty string", ""],
      ["whitespace-only", "   \n\t  "],
      ["shorter than 5 chars", "abcd"],
      ["greeting oi", "oi"],
      ["greeting olá with accent and mixed case", "Olá"],
      ["greeting ola without accent", "OLA"],
      ["spam teste", "Teste"],
    ])("drops %s", async (_label, input) => {
      const result = await intakePipeline.invoke(input);

      expect(result.llmPayload).toBeNull();
      expect(result.audit).toMatchObject({
        action: "drop",
        allowLlm: false,
        matchedRule: "drop_noise",
      });
    });
  });

  describe("escalate_human", () => {
    it.each([
      ["fraude", "Identifiquei uma FRAUDE no cadastro"],
      ["golpe", "Acho que cai em um golpe"],
      ["clonaram", "Clonaram meu aplicativo"],
      [
        "não reconheço compra with accents",
        "Não reconheço compra desta madrugada",
      ],
      [
        "nao reconheco compra without accents",
        "NAO RECONHECO COMPRA desta madrugada",
      ],
      ["invasão with accent", "Houve uma invasão na conta"],
      ["invasao without accent", "Houve uma INVASAo na conta"],
    ])("escalates %s", async (_label, input) => {
      const result = await intakePipeline.invoke(input);

      expect(result.llmPayload).toBeNull();
      expect(result.audit).toMatchObject({
        action: "escalate_human",
        allowLlm: false,
        priority: "critical",
        matchedRule: "fraud_escalation",
      });
    });

    it("still redacts PII into localVault and counts redactions", async () => {
      const input = `Clonaram meu cartao. CPF ${PII.cpf}, email ${PII.email}`;
      const result = await intakePipeline.invoke(input);

      expect(result.llmPayload).toBeNull();
      expect(result.audit.action).toBe("escalate_human");
      expect(result.audit.redactionsCount).toBe(2);
      expect(result.localVault.vaultMap).toEqual({
        "[EMAIL_1]": PII.email,
        "[CPF_1]": PII.cpf,
      });
    });
  });

  describe("billing", () => {
    it.each([
      ["boleto", "Quero a segunda via do BOLETO"],
      ["fatura", "Minha fatura veio errada"],
      ["estorno", "Solicito o estorno da compra"],
      ["cobrança with accent", "Essa cobrança está duplicada"],
      ["cobranca without accent", "Essa COBRANCA esta duplicada"],
      ["pix", "O PIX nao caiu na conta"],
    ])("routes %s to billing", async (_label, input) => {
      const result = await intakePipeline.invoke(input);

      expect(result.audit).toMatchObject({
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        matchedRule: "route_billing",
      });
      expect(result.llmPayload).toMatchObject({
        queue: "billing",
      });
      expect(result.llmPayload?.sanitizedText.length).toBeGreaterThan(0);
    });
  });

  describe("general_support", () => {
    it("falls back when a valid message has no special keywords", async () => {
      const result = await intakePipeline.invoke(
        "Quero alterar o horario de entrega",
      );

      expect(result.llmPayload).toEqual({
        sanitizedText: "Quero alterar o horario de entrega",
        queue: "general_support",
      });
      expect(result.audit).toEqual({
        action: "allow_llm",
        allowLlm: true,
        priority: "normal",
        redactionsCount: 0,
        matchedRule: "route_general",
        detectedLocale: "pt",
      });
    });

    it("does not treat a longer greeting-like sentence as drop noise", async () => {
      const result = await intakePipeline.invoke(
        "Ola, preciso alterar meu endereco de entrega",
      );

      expect(result.audit.matchedRule).toBe("route_general");
      expect(result.llmPayload?.queue).toBe("general_support");
    });
  });

  describe("zero-leak", () => {
    it("keeps raw PII out of JSON.stringify(llmPayload)", async () => {
      const input = [
        "Preciso da segunda via do boleto.",
        `CPF ${PII.cpf}`,
        `CNPJ ${PII.cnpj}`,
        `email ${PII.email}`,
        `telefone ${PII.phone}`,
      ].join(" ");

      const result = await intakePipeline.invoke(input);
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
});
