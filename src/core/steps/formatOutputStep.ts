import { RunnableLambda } from "@langchain/core/runnables";
import { intakeResultSchema, routedIntakeStateSchema } from "../schemas.ts";
import type { IntakeResult, RoutedIntakeState } from "../types.ts";

export const formatOutputStep: RunnableLambda<RoutedIntakeState, IntakeResult> =
  RunnableLambda.from((input: RoutedIntakeState): IntakeResult => {
    const state = routedIntakeStateSchema.parse(input);

    return intakeResultSchema.parse({
      llmPayload:
        state.allowLlm && state.queue !== null
          ? {
            sanitizedText: state.sanitizedText,
            queue: state.queue,
          }
          : null,
      localVault: {
        vaultMap: state.vaultMap,
      },
      audit: {
        action: state.action,
        allowLlm: state.allowLlm,
        priority: state.priority,
        redactionsCount: state.redactionsCount,
        matchedRule: state.matchedRule,
        detectedLocale: state.detectedLocale,
      },
      latencyMs: 0,
      security: {
        ...state.security,
        injectionBlocked: state.matchedRule === "block_prompt_injection",
        secretsRedacted: Object.keys(state.vaultMap).some((key) =>
          /^\[(?:API_KEY|TOKEN|JWT)_\d+\]$/.test(key),
        ),
      },
    });
  });
