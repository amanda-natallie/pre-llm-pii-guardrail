import { describe, expect, it } from "vitest";
import { redactPiiStep } from "../src/steps/redactPiiStep.ts";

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
    ].join(" | ");

    const { sanitizedText } = await redactPiiStep.invoke(input);

    for (const value of Object.values(pii)) {
      expect(sanitizedText).not.toContain(value);
    }
  });
});
