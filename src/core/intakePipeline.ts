import {
  RunnableLambda,
  RunnableSequence,
} from "@langchain/core/runnables";
import { roundLatencyMs } from "./latency.ts";
import { intakeInputSchema, intakeResultSchema, intakeStateSchema } from "./schemas.ts";
import { formatOutputStep } from "./steps/formatOutputStep.ts";
import { normalizeStep } from "./steps/normalizeStep.ts";
import { redactPiiStep } from "./steps/redactPiiStep.ts";
import { routeBranch } from "./steps/routeBranch.ts";
import type { IntakeResult, IntakeState } from "./types.ts";

const prepareIntakeStep: RunnableLambda<string, IntakeState> =
  RunnableLambda.from(async (input: string): Promise<IntakeState> => {
    const raw = intakeInputSchema.parse(input);
    const normalized = await normalizeStep.invoke(raw);
    const redacted = await redactPiiStep.invoke(normalized.text);

    return intakeStateSchema.parse({
      sanitizedText: redacted.sanitizedText,
      vaultMap: redacted.vaultMap,
      redactionsCount: redacted.redactionsCount,
      security: normalized.security,
    });
  });

const intakeSequence: RunnableSequence<string, IntakeResult> =
  RunnableSequence.from([prepareIntakeStep, routeBranch, formatOutputStep]);

export const intakePipeline: RunnableLambda<string, IntakeResult> =
  RunnableLambda.from(async (input: string, config): Promise<IntakeResult> => {
    const started = performance.now();
    const result = await intakeSequence.invoke(input, config);
    return intakeResultSchema.parse({
      ...result,
      latencyMs: roundLatencyMs(performance.now() - started),
    });
  });
