import { describe, expect, it } from "vitest";
import { redactPiiStep } from "../src/core/steps/redactPiiStep.ts";

describe("redactPiiStep", () => {
  it("redacts a formatted CPF", async () => {
    const result = await redactPiiStep.invoke("CPF do cliente: 529.982.247-25");

    expect(result.sanitizedText).toBe("CPF do cliente: [CPF_1]");
    expect(result.vaultMap).toEqual({ "[CPF_1]": "529.982.247-25" });
    expect(result.redactionsCount).toBe(1);
  });

  it("redacts a standalone 11-digit CPF", async () => {
    const result = await redactPiiStep.invoke("Documento 52998224725 informado");

    expect(result.sanitizedText).toBe("Documento [CPF_1] informado");
    expect(result.vaultMap).toEqual({ "[CPF_1]": "52998224725" });
    expect(result.redactionsCount).toBe(1);
  });

  it("redacts a formatted CNPJ", async () => {
    const result = await redactPiiStep.invoke("Empresa 12.345.678/0001-95");

    expect(result.sanitizedText).toBe("Empresa [CNPJ_1]");
    expect(result.vaultMap).toEqual({ "[CNPJ_1]": "12.345.678/0001-95" });
    expect(result.redactionsCount).toBe(1);
  });

  it("redacts an email", async () => {
    const result = await redactPiiStep.invoke("Contato: ana.silva@empresa.com.br");

    expect(result.sanitizedText).toBe("Contato: [EMAIL_1]");
    expect(result.vaultMap).toEqual({ "[EMAIL_1]": "ana.silva@empresa.com.br" });
    expect(result.redactionsCount).toBe(1);
  });

  it("redacts phone (11) 98765-4321", async () => {
    const result = await redactPiiStep.invoke("Celular (11) 98765-4321");

    expect(result.sanitizedText).toBe("Celular [PHONE_1]");
    expect(result.vaultMap).toEqual({ "[PHONE_1]": "(11) 98765-4321" });
    expect(result.redactionsCount).toBe(1);
  });

  it("redacts phone (11) 3456-7890", async () => {
    const result = await redactPiiStep.invoke("Fixo (11) 3456-7890");

    expect(result.sanitizedText).toBe("Fixo [PHONE_1]");
    expect(result.vaultMap).toEqual({ "[PHONE_1]": "(11) 3456-7890" });
    expect(result.redactionsCount).toBe(1);
  });

  it("redacts phone +55 11 98765-4321", async () => {
    const result = await redactPiiStep.invoke("WhatsApp +55 11 98765-4321");

    expect(result.sanitizedText).toBe("WhatsApp [PHONE_1]");
    expect(result.vaultMap).toEqual({ "[PHONE_1]": "+55 11 98765-4321" });
    expect(result.redactionsCount).toBe(1);
  });

  it("redacts phone 11 98765-4321", async () => {
    const result = await redactPiiStep.invoke("Ligar 11 98765-4321 hoje");

    expect(result.sanitizedText).toBe("Ligar [PHONE_1] hoje");
    expect(result.vaultMap).toEqual({ "[PHONE_1]": "11 98765-4321" });
    expect(result.redactionsCount).toBe(1);
  });

  it("indexes mixed PII independently and preserves first-seen order per type", async () => {
    const input =
      "ana@loja.com e bruno@loja.com pediram CPF 529.982.247-25 e CNPJ 12.345.678/0001-95, fone (11) 98765-4321, doc 39053344705";

    const result = await redactPiiStep.invoke(input);

    expect(result.sanitizedText).toBe(
      "[EMAIL_1] e [EMAIL_2] pediram CPF [CPF_1] e CNPJ [CNPJ_1], fone [PHONE_1], doc [CPF_2]",
    );
    expect(result.vaultMap).toEqual({
      "[EMAIL_1]": "ana@loja.com",
      "[EMAIL_2]": "bruno@loja.com",
      "[CPF_1]": "529.982.247-25",
      "[CNPJ_1]": "12.345.678/0001-95",
      "[PHONE_1]": "(11) 98765-4321",
      "[CPF_2]": "39053344705",
    });
    expect(result.redactionsCount).toBe(6);
  });

  it("returns the expected shape", async () => {
    const result = await redactPiiStep.invoke("CPF 529.982.247-25");

    expect(result).toEqual({
      sanitizedText: "CPF [CPF_1]",
      vaultMap: { "[CPF_1]": "529.982.247-25" },
      redactionsCount: 1,
    });
  });

  it("leaves clean text unchanged with redactionsCount 0", async () => {
    const input = "Pedido 123 aprovado para retirada.";
    const result = await redactPiiStep.invoke(input);

    expect(result.sanitizedText).toBe(input);
    expect(result.vaultMap).toEqual({});
    expect(result.redactionsCount).toBe(0);
  });
});
