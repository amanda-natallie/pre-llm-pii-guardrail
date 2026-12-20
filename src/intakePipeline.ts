import {
  RunnableLambda,
  RunnableSequence,
} from "@langchain/core/runnables";
import { intakeInputSchema, intakeStateSchema } from "./schemas.ts";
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
    });
  });

export const intakePipeline: RunnableSequence<string, IntakeResult> =
  RunnableSequence.from([prepareIntakeStep, routeBranch, formatOutputStep]);
