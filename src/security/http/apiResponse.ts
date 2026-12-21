import { applyCorsHeaders } from "./cors.ts";
import { clientIp, consumeRateLimit } from "./rateLimit.ts";
import { applySecurityHeaders } from "./securityHeaders.ts";

export const MAX_REQUEST_BODY_BYTES = 32 * 1024;

export function finalizeResponse(request: Request, response: Response): Response {
  const headers = new Headers(response.headers);
  applySecurityHeaders(headers);
  applyCorsHeaders(request, headers);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function jsonApiResponse(
  request: Request,
  body: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {},
): Response {
  return finalizeResponse(
    request,
    Response.json(body, {
      status,
      headers: extraHeaders,
    }),
  );
}

export function guardApiRequest(request: Request): Response | null {
  const limit = consumeRateLimit(clientIp(request));
  if (limit.allowed) {
    return null;
  }

  return jsonApiResponse(
    request,
    { error: "Too many requests" },
    429,
    { "Retry-After": String(limit.retryAfterSeconds) },
  );
}

export async function readJsonBody(
  request: Request,
): Promise<
  | { ok: true; value: unknown }
  | { ok: false; status: 400 | 413; error: string }
> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) {
    return { ok: false, status: 400, error: "Content-Type must be application/json" };
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null && Number(contentLength) > MAX_REQUEST_BODY_BYTES) {
    return { ok: false, status: 413, error: "Request body too large" };
  }

  const buffer = await request.arrayBuffer();
  if (buffer.byteLength > MAX_REQUEST_BODY_BYTES) {
    return { ok: false, status: 413, error: "Request body too large" };
  }

  try {
    return {
      ok: true,
      value: JSON.parse(new TextDecoder().decode(buffer)) as unknown,
    };
  } catch {
    return { ok: false, status: 400, error: "Invalid JSON" };
  }
}
