import { InputValidationError } from "../../../src/core/errors.ts";
import {
  finalizeResponse,
  guardApiRequest,
  jsonApiResponse,
  readJsonBody,
} from "../../../src/security/http/apiResponse.ts";
import { intakeRequestSchema } from "../../../src/security/http/apiSchemas.ts";
import {
  buildIntakeTracingConfig,
  enablePiiSafeLangSmithHiding,
  flushTracingCallbacks,
  isTracingEnabled,
} from "../../../src/observability/tracingRuntime.ts";
import { intakePipeline } from "../../../src/core/intakePipeline.ts";

export async function POST(request: Request): Promise<Response> {
  const limited = guardApiRequest(request);
  if (limited !== null) {
    return limited;
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonApiResponse(request, { error: body.error }, body.status);
  }

  const parsed = intakeRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return jsonApiResponse(request, { error: "Invalid intake payload" }, 400);
  }

  try {
    const tracingEnabled = isTracingEnabled();
    if (tracingEnabled) {
      enablePiiSafeLangSmithHiding();
    }

    const result = tracingEnabled
      ? await intakePipeline.invoke(
          parsed.data.message,
          buildIntakeTracingConfig(),
        )
      : await intakePipeline.invoke(parsed.data.message);

    await flushTracingCallbacks();

    return jsonApiResponse(request, result, 200, {
      "Cache-Control": "no-store",
    });
  } catch (error) {
    await flushTracingCallbacks();
    if (error instanceof InputValidationError) {
      return jsonApiResponse(request, { error: error.message }, 400);
    }
    return jsonApiResponse(request, { error: "Intake failed" }, 500);
  }
}

export async function OPTIONS(request: Request): Promise<Response> {
  const limited = guardApiRequest(request);
  if (limited !== null) {
    return limited;
  }

  return finalizeResponse(request, new Response(null, { status: 204 }));
}
