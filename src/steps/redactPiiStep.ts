import { RunnableLambda } from "@langchain/core/runnables";
import { redactPiiInputSchema, redactPiiOutputSchema } from "../schemas.ts";
import type { RedactPiiOutput, VaultMap } from "../types.ts";

type PiiKind = "EMAIL" | "CNPJ" | "CPF" | "PHONE";

const DETECTORS: ReadonlyArray<{ kind: PiiKind; pattern: RegExp }> = [
  {
    kind: "EMAIL",
    pattern: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  },
  {
    kind: "CNPJ",
    pattern: /\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}/g,
  },
  {
    kind: "CPF",
    pattern: /\d{3}\.\d{3}\.\d{3}-\d{2}/g,
  },
  {
    kind: "PHONE",
    pattern: /\+55 \d{2} \d{5}-\d{4}/g,
  },
  {
    kind: "PHONE",
    pattern: /\(\d{2}\) \d{5}-\d{4}/g,
  },
  {
    kind: "PHONE",
    pattern: /\(\d{2}\) \d{4}-\d{4}/g,
  },
  {
    kind: "PHONE",
    pattern: /(?<!\d)\d{2} \d{5}-\d{4}(?!\d)/g,
  },
  {
    kind: "PHONE",
    pattern:
      /(?<=\b(?:celular|whatsapp|telefone|fone|numero|número)\b[:\s-]*)\d{2}9\d{8}(?!\d)/gi,
  },
  {
    kind: "CPF",
    pattern: /(?<!\d)\d{11}(?!\d)/g,
  },
];

function redactPii(text: string): RedactPiiOutput {
  const vaultMap: VaultMap = {};
  const counters: Record<PiiKind, number> = {
    EMAIL: 0,
    CNPJ: 0,
    CPF: 0,
    PHONE: 0,
  };

  let sanitizedText = text;
  let redactionsCount = 0;

  for (const { kind, pattern } of DETECTORS) {
    sanitizedText = sanitizedText.replace(pattern, (match) => {
      counters[kind] += 1;
      const placeholder = `[${kind}_${counters[kind]}]`;
      vaultMap[placeholder] = match;
      redactionsCount += 1;
      return placeholder;
    });
  }

  return redactPiiOutputSchema.parse({
    sanitizedText,
    vaultMap,
    redactionsCount,
  });
}

export const redactPiiStep: RunnableLambda<string, RedactPiiOutput> =
  RunnableLambda.from((input: string): RedactPiiOutput => {
    const raw = redactPiiInputSchema.parse(input);
    return redactPii(raw);
  });
