import {
  finalizeResponse,
  jsonApiResponse,
} from "../../../src/security/http/apiResponse.ts";
import { isTracingEnabled } from "../../../src/observability/tracingRuntime.ts";

export async function GET(request: Request): Promise<Response> {
  return jsonApiResponse(
    request,
    {
      status: "ok",
      tracingEnabled: isTracingEnabled(),
    },
    200,
    { "Cache-Control": "no-store" },
  );
}

export async function OPTIONS(request: Request): Promise<Response> {
  return finalizeResponse(request, new Response(null, { status: 204 }));
}
