import { z } from "zod";
import { InputValidationError } from "../errors.ts";
import { intakePipeline } from "../intakePipeline.ts";
import { rehydrate } from "../rehydrate.ts";
import { rehydrateInputSchema } from "../schemas.ts";
import { jsonResponse } from "./cors.ts";

const intakeRequestSchema = z.object({
  message: z.string({
    error: "message must be a string",
  }),
});

const rehydrateRequestSchema = rehydrateInputSchema;

async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

function validationError(message: string): Response {
  return jsonResponse({ error: message }, 400);
}

export function handleHealth(): Response {
  return jsonResponse({ status: "ok" });
}

export async function handleIntake(request: Request): Promise<Response> {
  const parsed = intakeRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return validationError("message must be a string");
  }

  try {
    const result = await intakePipeline.invoke(parsed.data.message);
    return jsonResponse(result);
  } catch (error) {
    if (error instanceof InputValidationError) {
      return validationError(error.message);
    }
    throw error;
  }
}

export async function handleRehydrate(request: Request): Promise<Response> {
  const parsed = rehydrateRequestSchema.safeParse(await readJson(request));
  if (!parsed.success) {
    return validationError(
      "text must be a string and vaultMap must be a Record<string, string>",
    );
  }

  return jsonResponse({
    rehydratedText: rehydrate(parsed.data.text, parsed.data.vaultMap),
  });
}
