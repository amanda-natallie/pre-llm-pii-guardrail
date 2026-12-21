import type { DetectedLocale, IntakeResult, LlmPayload } from "../core/types.ts";

export type SafeTracePayload = {
  audit: IntakeResult["audit"];
  llmPayload: LlmPayload | null;
  security: IntakeResult["security"] | null;
};

export type SafeTracingConfig = {
  metadata: SafeTracePayload;
  tags: string[];
};

const ACTIONS = new Set(["drop", "escalate_human", "allow_llm"]);
const PRIORITIES = new Set(["low", "normal", "critical"]);
const RULES = new Set([
  "drop_noise",
  "block_prompt_injection",
  "fraud_escalation",
  "route_billing",
  "route_general",
]);
const LOCALES = new Set(["pt", "en", "es", "unknown"]);
const QUEUES = new Set(["billing", "general_support"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function asAction(value: unknown): IntakeResult["audit"]["action"] {
  return typeof value === "string" && ACTIONS.has(value)
    ? (value as IntakeResult["audit"]["action"])
    : "drop";
}

function asPriority(value: unknown): IntakeResult["audit"]["priority"] {
  return typeof value === "string" && PRIORITIES.has(value)
    ? (value as IntakeResult["audit"]["priority"])
    : "low";
}

function asRule(value: unknown): IntakeResult["audit"]["matchedRule"] {
  return typeof value === "string" && RULES.has(value)
    ? (value as IntakeResult["audit"]["matchedRule"])
    : "drop_noise";
}

function asLocale(value: unknown): DetectedLocale {
  return typeof value === "string" && LOCALES.has(value)
    ? (value as DetectedLocale)
    : "unknown";
}

function asLlmPayload(value: unknown): LlmPayload | null {
  if (!isRecord(value) || typeof value.sanitizedText !== "string") {
    return null;
  }
  if (typeof value.queue !== "string" || !QUEUES.has(value.queue)) {
    return null;
  }
  return {
    sanitizedText: value.sanitizedText,
    queue: value.queue as LlmPayload["queue"],
  };
}

function readSafeResult(payload: unknown): SafeTracePayload {
  const empty: SafeTracePayload = {
    audit: {
      action: "drop",
      allowLlm: false,
      priority: "low",
      redactionsCount: 0,
      matchedRule: "drop_noise",
      detectedLocale: "unknown",
    },
    llmPayload: null,
    security: null,
  };

  if (!isRecord(payload)) {
    return empty;
  }

  const result = isRecord(payload.result) ? payload.result : payload;
  const audit = isRecord(result.audit) ? result.audit : {};

  return {
    audit: {
      action: asAction(audit.action),
      allowLlm: Boolean(audit.allowLlm),
      priority: asPriority(audit.priority),
      redactionsCount:
        typeof audit.redactionsCount === "number" ? audit.redactionsCount : 0,
      matchedRule: asRule(audit.matchedRule),
      detectedLocale: asLocale(audit.detectedLocale),
    },
    llmPayload: asLlmPayload(result.llmPayload),
    security: isRecord(result.security)
      ? {
          markupStripped: Boolean(result.security.markupStripped),
          invisibleCharsStripped: Boolean(result.security.invisibleCharsStripped),
          placeholdersNeutralized: Boolean(
            result.security.placeholdersNeutralized,
          ),
          injectionBlocked: Boolean(result.security.injectionBlocked),
          secretsRedacted: Boolean(result.security.secretsRedacted),
        }
      : null,
  };
}

export function sanitizeTracePayload(payload: unknown): SafeTracePayload {
  return readSafeResult(payload);
}

export function createSafeTracingConfig(input: {
  message?: string;
  result: unknown;
  tags?: readonly string[];
}): SafeTracingConfig {
  return {
    metadata: sanitizeTracePayload(input.result),
    tags: [...(input.tags ?? [])],
  };
}
