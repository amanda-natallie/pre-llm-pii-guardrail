import { RunnableLambda } from "@langchain/core/runnables";
import { normalizeInputSchema, normalizeOutputSchema } from "../schemas.ts";
import { assertSafeInputLength, sanitizeInput } from "../../security/input.ts";
import type { NormalizeOutput } from "../types.ts";

function normalizeText(raw: string): string {
  return sanitizeInput(raw)
    .trim()
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n");
}

export const normalizeStep: RunnableLambda<string, NormalizeOutput> =
  RunnableLambda.from((input: string): NormalizeOutput => {
    const raw = normalizeInputSchema.parse(input);
    assertSafeInputLength(raw);
    return normalizeOutputSchema.parse({
      text: normalizeText(raw),
      originalLength: raw.length,
    });
  });
