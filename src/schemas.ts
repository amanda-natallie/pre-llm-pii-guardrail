import { z } from "zod";

export const normalizeInputSchema = z.string();

export const normalizeOutputSchema = z.object({
  text: z.string(),
  originalLength: z.number().int().nonnegative(),
});

export const redactPiiInputSchema = z.string();

export const vaultMapSchema = z.record(z.string(), z.string());

export const redactPiiOutputSchema = z.object({
  sanitizedText: z.string(),
  vaultMap: vaultMapSchema,
  redactionsCount: z.number().int().nonnegative(),
});

export const rehydrateInputSchema = z.object({
  text: z.string(),
  vaultMap: vaultMapSchema,
});
