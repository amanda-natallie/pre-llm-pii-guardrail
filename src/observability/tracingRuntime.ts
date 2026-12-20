import { awaitAllCallbacks } from "@langchain/core/callbacks/promises";
import { createSafeTracingConfig } from "./tracing.ts";

function hasUsableLangSmithKey(value: string | undefined): boolean {
  if (value === undefined) {
    return false;
  }
  const key = value.trim();
  return (
    key.length > 0 &&
    !key.startsWith("<") &&
    key !== "YOUR_LANGSMITH_API_KEY"
  );
}

export function isTracingEnabled(): boolean {
  const tracingFlag =
    process.env.LANGSMITH_TRACING === "true" ||
    process.env.LANGCHAIN_TRACING_V2 === "true";
  return hasUsableLangSmithKey(process.env.LANGSMITH_API_KEY) && tracingFlag;
}

export function buildIntakeTracingConfig(): {
  runName: string;
  tags: string[];
  metadata: Record<string, unknown>;
} {
  const safe = createSafeTracingConfig({
    result: {
      audit: {
        action: "drop",
        allowLlm: false,
        priority: "low",
        redactionsCount: 0,
        matchedRule: "drop_noise",
        detectedLocale: "unknown",
      },
      llmPayload: null,
    },
    tags: ["intake", "guardrail", "pii-safe"],
  });

  return {
    runName: "intake_guardrail",
    tags: safe.tags,
    metadata: {
      piiSafe: true,
    },
  };
}

export async function flushTracingCallbacks(): Promise<void> {
  try {
    await awaitAllCallbacks();
  } catch {
    // Tracing must never fail the request path.
  }
}

export function enablePiiSafeLangSmithHiding(): void {
  process.env.LANGSMITH_HIDE_INPUTS = "true";
  process.env.LANGSMITH_HIDE_OUTPUTS = "true";
}
