import { describe, expect, it } from "vitest";
import { redactPiiStep } from "../src/core/steps/redactPiiStep.ts";

describe("global PII redaction", () => {
  it("redacts Brazilian CPF and CNPJ with indexed placeholders", async () => {
    const result = await redactPiiStep.invoke(
      "CPF 529.982.247-25 e CNPJ 12.345.678/0001-95",
    );

    expect(result.sanitizedText).toBe("CPF [CPF_1] e CNPJ [CNPJ_1]");
    expect(result.vaultMap).toEqual({
      "[CPF_1]": "529.982.247-25",
      "[CNPJ_1]": "12.345.678/0001-95",
    });
  });

  it("redacts a US SSN", async () => {
    const result = await redactPiiStep.invoke("SSN 123-45-6789 on file");

    expect(result.sanitizedText).toBe("SSN [SSN_1] on file");
    expect(result.vaultMap).toEqual({ "[SSN_1]": "123-45-6789" });
  });

  it("redacts Luhn-valid card numbers with spaces or hyphens", async () => {
    const spaced = await redactPiiStep.invoke("card 4111 1111 1111 1111");
    const hyphenated = await redactPiiStep.invoke("card 4111-1111-1111-1111");

    expect(spaced.sanitizedText).toBe("card [CARD_1]");
    expect(spaced.vaultMap).toEqual({ "[CARD_1]": "4111 1111 1111 1111" });
    expect(hyphenated.sanitizedText).toBe("card [CARD_1]");
    expect(hyphenated.vaultMap).toEqual({ "[CARD_1]": "4111-1111-1111-1111" });
  });

  it("does not redact a 16-digit sequence that fails Luhn", async () => {
    const result = await redactPiiStep.invoke("id 4111 1111 1111 1112");

    expect(result.sanitizedText).toBe("id 4111 1111 1111 1112");
    expect(result.vaultMap).toEqual({});
    expect(result.redactionsCount).toBe(0);
  });

  it("redacts an IBAN", async () => {
    const result = await redactPiiStep.invoke(
      "Transfer to GB82 WEST 1234 5698 7654 32 today",
    );

    expect(result.sanitizedText).toBe("Transfer to [IBAN_1] today");
    expect(result.vaultMap).toEqual({
      "[IBAN_1]": "GB82 WEST 1234 5698 7654 32",
    });
  });

  it("redacts international E.164 phones and Brazilian phones", async () => {
    const us = await redactPiiStep.invoke("Call +1 415 555 2671");
    const uk = await redactPiiStep.invoke("Call +44 20 7946 0958");
    const br = await redactPiiStep.invoke("Ligar (11) 98765-4321");

    expect(us.sanitizedText).toBe("Call [PHONE_1]");
    expect(us.vaultMap).toEqual({ "[PHONE_1]": "+1 415 555 2671" });
    expect(uk.sanitizedText).toBe("Call [PHONE_1]");
    expect(uk.vaultMap).toEqual({ "[PHONE_1]": "+44 20 7946 0958" });
    expect(br.vaultMap).toEqual({ "[PHONE_1]": "(11) 98765-4321" });
  });

  it("keeps overlapping global PII types distinct", async () => {
    const result = await redactPiiStep.invoke(
      "SSN 123-45-6789 card 4111 1111 1111 1111 IBAN GB82WEST12345698765432 phone +1 415 555 2671 email ana@loja.com CPF 529.982.247-25",
    );

    expect(result.vaultMap).toEqual({
      "[EMAIL_1]": "ana@loja.com",
      "[IBAN_1]": "GB82WEST12345698765432",
      "[CARD_1]": "4111 1111 1111 1111",
      "[SSN_1]": "123-45-6789",
      "[PHONE_1]": "+1 415 555 2671",
      "[CPF_1]": "529.982.247-25",
    });
    expect(result.sanitizedText).toContain("[SSN_1]");
    expect(result.sanitizedText).toContain("[CARD_1]");
    expect(result.sanitizedText).toContain("[IBAN_1]");
    expect(result.sanitizedText).not.toContain("123-45-6789");
    expect(result.sanitizedText).not.toContain("4111 1111 1111 1111");
  });
});
