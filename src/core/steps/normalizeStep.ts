import { RunnableLambda } from "@langchain/core/runnables";
import { neutralizeUserPlaceholders } from "../placeholderSafety.ts";
import { normalizeInputSchema, normalizeOutputSchema } from "../schemas.ts";
import {
  assertSafeInputLength,
  inspectInputHygiene,
} from "../../security/input.ts";
import { sanitizeMarkup } from "../../security/markup.ts";
import type { NormalizeOutput } from "../types.ts";

function normalizeText(raw: string): NormalizeOutput["security"] & { text: string } {
  const hygiene = inspectInputHygiene(raw);
  const markup = sanitizeMarkup(hygiene.text);
  const placeholders = neutralizeUserPlaceholders(markup.text);
  const text = placeholders.text
    .trim()
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n");

  return {
    text,
    markupStripped: markup.stripped,
    invisibleCharsStripped: hygiene.invisibleCharsStripped,
    placeholdersNeutralized: placeholders.neutralized,
  };
}

export const normalizeStep: RunnableLambda<string, NormalizeOutput> =
  RunnableLambda.from((input: string): NormalizeOutput => {
    const raw = normalizeInputSchema.parse(input);
    assertSafeInputLength(raw);
    const normalized = normalizeText(raw);
    return normalizeOutputSchema.parse({
      text: normalized.text,
      originalLength: raw.length,
      security: {
        markupStripped: normalized.markupStripped,
        invisibleCharsStripped: normalized.invisibleCharsStripped,
        placeholdersNeutralized: normalized.placeholdersNeutralized,
      },
    });
  });
