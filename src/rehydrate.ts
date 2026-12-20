import { rehydrateInputSchema } from "./schemas.ts";
import type { VaultMap } from "./types.ts";

export function rehydrate(text: string, vaultMap: VaultMap): string {
  const input = rehydrateInputSchema.parse({ text, vaultMap });
  const placeholders = Object.keys(input.vaultMap).sort(
    (left, right) => right.length - left.length,
  );

  let restored = input.text;
  for (const placeholder of placeholders) {
    const original = input.vaultMap[placeholder];
    if (original === undefined) {
      continue;
    }
    restored = restored.split(placeholder).join(original);
  }

  return restored;
}
