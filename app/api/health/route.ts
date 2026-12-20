import {
  finalizeResponse,
  jsonApiResponse,
} from "../../../src/http/apiResponse.ts";
import { isTracingEnabled } from "../../../src/http/tracingRuntime.ts";

export async function GET(request: Request): Promise<Response> {
  return jsonApiResponse(request, {
    status: "ok",
    tracingEnabled: isTracingEnabled(),
  });
}

export async function OPTIONS(request: Request): Promise<Response> {
  return finalizeResponse(request, new Response(null, { status: 204 }));
}
