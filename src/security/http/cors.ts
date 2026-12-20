function parseAllowedOrigins(): string[] {
  return (process.env.ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0 && origin !== "*");
}

export function resolveAllowedOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (origin === null || origin.length === 0) {
    return null;
  }

  const allowlist = parseAllowedOrigins();
  if (allowlist.length > 0) {
    return allowlist.includes(origin) ? origin : null;
  }

  try {
    return origin === new URL(request.url).origin ? origin : null;
  } catch {
    return null;
  }
}

export function applyCorsHeaders(request: Request, headers: Headers): void {
  const allowedOrigin = resolveAllowedOrigin(request);
  if (allowedOrigin === null) {
    return;
  }

  headers.set("Access-Control-Allow-Origin", allowedOrigin);
  headers.set("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  headers.set("Vary", "Origin");
}
