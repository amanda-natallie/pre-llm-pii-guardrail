import {
  finalizeResponse,
  guardApiRequest,
  jsonApiResponse,
  readJsonBody,
} from "../../../src/security/http/apiResponse.ts";
import {
  hasBlockedVaultKey,
  rehydrateRequestSchema,
} from "../../../src/security/http/apiSchemas.ts";
import { rehydrate } from "../../../src/core/rehydrate.ts";

export async function POST(request: Request): Promise<Response> {
  const limited = guardApiRequest(request);
  if (limited !== null) {
    return limited;
  }

  const body = await readJsonBody(request);
  if (!body.ok) {
    return jsonApiResponse(request, { error: body.error }, body.status);
  }

  if (
    typeof body.value === "object" &&
    body.value !== null &&
    "vaultMap" in body.value &&
    hasBlockedVaultKey((body.value as { vaultMap: unknown }).vaultMap)
  ) {
    return jsonApiResponse(request, { error: "Invalid rehydrate payload" }, 400);
  }

  const parsed = rehydrateRequestSchema.safeParse(body.value);
  if (!parsed.success) {
    return jsonApiResponse(request, { error: "Invalid rehydrate payload" }, 400);
  }

  return jsonApiResponse(
    request,
    {
      rehydratedText: rehydrate(parsed.data.text, parsed.data.vaultMap),
    },
    200,
    { "Cache-Control": "no-store" },
  );
}

export async function OPTIONS(request: Request): Promise<Response> {
  const limited = guardApiRequest(request);
  if (limited !== null) {
    return limited;
  }

  return finalizeResponse(request, new Response(null, { status: 204 }));
}
