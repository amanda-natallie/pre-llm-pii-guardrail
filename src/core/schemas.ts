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

export const intakeInputSchema = z.string();

export const intakeStateSchema = z.object({
  sanitizedText: z.string(),
  vaultMap: vaultMapSchema,
  redactionsCount: z.number().int().nonnegative(),
});

export const intakeActionSchema = z.enum(["drop", "escalate_human", "allow_llm"]);
export const intakePrioritySchema = z.enum(["low", "normal", "critical"]);
export const intakeQueueSchema = z.enum(["billing", "general_support"]);
export const intakeRuleSchema = z.enum([
  "drop_noise",
  "block_prompt_injection",
  "fraud_escalation",
  "route_billing",
  "route_general",
]);
export const detectedLocaleSchema = z.enum(["pt", "en", "es", "unknown"]);

export const routedIntakeStateSchema = intakeStateSchema.extend({
  action: intakeActionSchema,
  allowLlm: z.boolean(),
  priority: intakePrioritySchema,
  matchedRule: intakeRuleSchema,
  queue: intakeQueueSchema.nullable(),
  detectedLocale: detectedLocaleSchema,
});

export const llmPayloadSchema = z.object({
  sanitizedText: z.string(),
  queue: intakeQueueSchema,
});

export const intakeResultSchema = z.object({
  llmPayload: llmPayloadSchema.nullable(),
  localVault: z.object({
    vaultMap: vaultMapSchema,
  }),
  audit: z.object({
    action: intakeActionSchema,
    allowLlm: z.boolean(),
    priority: intakePrioritySchema,
    redactionsCount: z.number().int().nonnegative(),
    matchedRule: intakeRuleSchema,
    detectedLocale: detectedLocaleSchema,
  }),
  latencyMs: z.number().nonnegative(),
});
