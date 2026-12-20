export const PLACEHOLDER_KINDS = [
  "EMAIL",
  "CPF",
  "CNPJ",
  "PHONE",
  "SSN",
  "CARD",
  "IBAN",
  "API_KEY",
  "TOKEN",
  "JWT",
] as const;

export type PlaceholderKind = (typeof PLACEHOLDER_KINDS)[number];

const KIND_GROUP = PLACEHOLDER_KINDS.join("|");

export const PLACEHOLDER_PATTERN = new RegExp(`\\[(?:${KIND_GROUP})_\\d+\\]`, "g");
export const PLACEHOLDER_EXACT = new RegExp(`^\\[(?:${KIND_GROUP})_\\d+\\]$`);
export const PLACEHOLDER_SPLIT = new RegExp(`(\\[(?:${KIND_GROUP})_\\d+\\])`, "g");
