import { RunnableLambda } from "@langchain/core/runnables";
import { redactPiiInputSchema, redactPiiOutputSchema } from "../schemas.ts";
import type { RedactPiiOutput, VaultMap } from "../types.ts";

type PiiKind =
  | "EMAIL"
  | "CNPJ"
  | "CPF"
  | "PHONE"
  | "SSN"
  | "CARD"
  | "IBAN"
  | "API_KEY"
  | "TOKEN"
  | "JWT";

type Detector = {
  kind: PiiKind;
  pattern: RegExp;
  accept?: (match: string) => boolean;
};

export function luhnValid(digits: string): boolean {
  if (digits.length < 13 || digits.length > 19 || !/^\d+$/.test(digits)) {
    return false;
  }

  let sum = 0;
  let doubleDigit = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let value = digits.charCodeAt(index) - 48;
    if (doubleDigit) {
      value *= 2;
      if (value > 9) {
        value -= 9;
      }
    }
    sum += value;
    doubleDigit = !doubleDigit;
  }
  return sum % 10 === 0;
}

function cardDigits(match: string): string {
  return match.replace(/\D/g, "");
}

const DETECTORS: ReadonlyArray<Detector> = [
  {
    kind: "JWT",
    pattern:
      /\beyJ[A-Za-z0-9_-]{10,512}\.[A-Za-z0-9_-]{10,512}\.[A-Za-z0-9_-]{10,512}\b/g,
  },
  {
    kind: "API_KEY",
    pattern: /\bsk-[A-Za-z0-9_-]{20,200}\b/g,
  },
  {
    kind: "API_KEY",
    pattern: /\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,128}\b/g,
  },
  {
    kind: "TOKEN",
    pattern: /\bghp_[A-Za-z0-9]{20,255}\b/g,
  },
  {
    kind: "TOKEN",
    pattern: /\bgithub_pat_[A-Za-z0-9_]{20,255}\b/g,
  },
  {
    kind: "TOKEN",
    pattern: /\bBearer [A-Za-z0-9._~+/=-]{16,512}\b/g,
  },
  {
    kind: "EMAIL",
    pattern:
      /[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]{1,63}(?:\.[A-Za-z0-9-]{1,63}){0,4}\.[A-Za-z]{2,63}/g,
  },
  {
    kind: "IBAN",
    pattern: /\b[A-Z]{2}\d{2}(?:[A-Z0-9]{11,30}|(?: [A-Z0-9]{1,4}){3,8})\b/gi,
  },
  {
    kind: "CARD",
    pattern: /(?<![+\d])(?:\d[ -]?){12,18}\d(?!\d)/g,
    accept: (match) => luhnValid(cardDigits(match)),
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
    kind: "SSN",
    pattern: /(?<!\d)\d{3}-\d{2}-\d{4}(?!\d)/g,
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
    pattern: /\+[1-9]\d{0,2}(?: \d{1,4}){2,5}(?!\d)/g,
  },
  {
    kind: "PHONE",
    pattern: /\+[1-9]\d{7,14}(?!\d)/g,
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
    SSN: 0,
    CARD: 0,
    IBAN: 0,
    API_KEY: 0,
    TOKEN: 0,
    JWT: 0,
  };

  let sanitizedText = text;
  let redactionsCount = 0;

  for (const { kind, pattern, accept } of DETECTORS) {
    sanitizedText = sanitizedText.replace(pattern, (match) => {
      if (accept !== undefined && !accept(match)) {
        return match;
      }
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
