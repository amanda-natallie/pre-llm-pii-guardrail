import { rehydrateInputSchema } from "./schemas.ts";
import type { VaultMap } from "./types.ts";

const PLACEHOLDER_PATTERN = /\[(?:EMAIL|CPF|CNPJ|PHONE|SSN|CARD|IBAN)_\d+\]/g;
const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function toSafeVault(vaultMap: VaultMap): Map<string, string> {
  const vault = new Map<string, string>();
  for (const key of Object.keys(vaultMap)) {
    if (BLOCKED_KEYS.has(key) || !Object.hasOwn(vaultMap, key)) {
      continue;
    }
    if (!/^\[(?:EMAIL|CPF|CNPJ|PHONE|SSN|CARD|IBAN)_\d+\]$/.test(key)) {
      continue;
    }
    const original = vaultMap[key];
    if (typeof original === "string") {
      vault.set(key, original);
    }
  }
  return vault;
}

export function rehydrate(text: string, vaultMap: VaultMap): string {
  const input = rehydrateInputSchema.parse({ text, vaultMap });
  const vault = toSafeVault(input.vaultMap);

  return input.text.replace(PLACEHOLDER_PATTERN, (placeholder) => {
    return vault.has(placeholder)
      ? (vault.get(placeholder) ?? placeholder)
      : placeholder;
  });
}
