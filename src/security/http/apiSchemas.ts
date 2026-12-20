import { z } from "zod";

const BLOCKED_VAULT_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const VAULT_KEY_PATTERN = /^\[[A-Z]+(?:_[A-Z]+)*_\d+\]$/;

export const intakeRequestSchema = z.object({
  message: z.string().max(10_000),
});

export const rehydrateRequestSchema = z
  .object({
    text: z.string().max(10_000),
    vaultMap: z.record(z.string(), z.string()),
  })
  .superRefine((value, context) => {
    const entries = Object.entries(value.vaultMap);
    if (entries.length > 100) {
      context.addIssue({
        code: "custom",
        message: "vaultMap exceeds 100 entries",
        path: ["vaultMap"],
      });
    }

    for (const key of Object.keys(value.vaultMap)) {
      if (BLOCKED_VAULT_KEYS.has(key) || !VAULT_KEY_PATTERN.test(key)) {
        context.addIssue({
          code: "custom",
          message: "vaultMap keys must be placeholders",
          path: ["vaultMap", key],
        });
      }
    }
  });

export function hasBlockedVaultKey(vaultMap: unknown): boolean {
  if (typeof vaultMap !== "object" || vaultMap === null) {
    return false;
  }

  return Object.keys(vaultMap).some((key) => BLOCKED_VAULT_KEYS.has(key));
}
