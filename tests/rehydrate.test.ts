import { describe, expect, it } from "vitest";
import { redactPiiStep } from "../src/core/steps/redactPiiStep.ts";
import { rehydrate } from "../src/core/rehydrate.ts";

describe("rehydrate", () => {
  it("restores every placeholder from vaultMap", () => {
    const sanitized = "Falar com [EMAIL_1] no [PHONE_1] sobre [CPF_1]";
    const vaultMap = {
      "[EMAIL_1]": "ana@loja.com",
      "[PHONE_1]": "(11) 98765-4321",
      "[CPF_1]": "529.982.247-25",
    };

    expect(rehydrate(sanitized, vaultMap)).toBe(
      "Falar com ana@loja.com no (11) 98765-4321 sobre 529.982.247-25",
    );
  });

  it("round-trips sanitized text back to the redactor input", async () => {
    const input =
      "Cliente 529.982.247-25, email cliente@ex.com, CNPJ 12.345.678/0001-95, tel (11) 3456-7890";
    const { sanitizedText, vaultMap } = await redactPiiStep.invoke(input);

    expect(rehydrate(sanitizedText, vaultMap)).toBe(input);
  });
});
