import { describe, expect, it } from "vitest";
import { redactPiiStep } from "../src/core/steps/redactPiiStep.ts";

describe("zero-leak", () => {
  it("removes raw CPF, CNPJ, email, and phone values from sanitizedText", async () => {
    const pii = {
      formattedCpf: "529.982.247-25",
      bareCpf: "39053344705",
      cnpj: "12.345.678/0001-95",
      email: "titular@empresa.com.br",
      phoneMobile: "(11) 98765-4321",
      phoneLandline: "(11) 3456-7890",
      phoneIntl: "+55 11 98765-4321",
      phoneSpaced: "11 98765-4321",
      ssn: "123-45-6789",
      card: "4111 1111 1111 1111",
      iban: "GB82 WEST 1234 5698 7654 32",
      phoneUs: "+1 415 555 2671",
    };

    const input = [
      `CPF ${pii.formattedCpf}`,
      `doc ${pii.bareCpf}`,
      `CNPJ ${pii.cnpj}`,
      `email ${pii.email}`,
      `cel ${pii.phoneMobile}`,
      `fixo ${pii.phoneLandline}`,
      `intl ${pii.phoneIntl}`,
      `spaced ${pii.phoneSpaced}`,
      `ssn ${pii.ssn}`,
      `card ${pii.card}`,
      `iban ${pii.iban}`,
      `us ${pii.phoneUs}`,
    ].join(" | ");

    const { sanitizedText } = await redactPiiStep.invoke(input);

    for (const value of Object.values(pii)) {
      expect(sanitizedText).not.toContain(value);
    }
  });
});
