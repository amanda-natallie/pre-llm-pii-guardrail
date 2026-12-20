import { PLACEHOLDER_EXACT, PLACEHOLDER_PATTERN } from "./placeholders.ts";
import { rehydrateInputSchema } from "./schemas.ts";
import type { VaultMap } from "./types.ts";

const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function toSafeVault(vaultMap: VaultMap): Map<string, string> {
  const vault = new Map<string, string>();
  for (const key of Object.keys(vaultMap)) {
    if (BLOCKED_KEYS.has(key) || !Object.hasOwn(vaultMap, key)) {
      continue;
    }
    if (!PLACEHOLDER_EXACT.test(key)) {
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
