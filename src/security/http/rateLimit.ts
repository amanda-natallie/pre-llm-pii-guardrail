const WINDOW_MS = 60_000;
const MAX_REQUESTS = 60;
const MAX_IP_LENGTH = 64;

const hits = new Map<string, number[]>();

function normalizeIp(value: string | null): string {
  if (value === null) {
    return "unknown";
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_IP_LENGTH) {
    return "unknown";
  }
  return trimmed;
}

export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded !== null && forwarded.trim().length > 0) {
    return normalizeIp(forwarded.split(",")[0] ?? null);
  }

  return normalizeIp(request.headers.get("x-real-ip"));
}

export function consumeRateLimit(ip: string): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((stamp) => now - stamp < WINDOW_MS);

  if (recent.length >= MAX_REQUESTS) {
    hits.set(ip, recent);
    const oldest = recent[0] ?? now;
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((WINDOW_MS - (now - oldest)) / 1000)),
    };
  }

  recent.push(now);
  hits.set(ip, recent);
  pruneExpiredHits(now);
  return { allowed: true, retryAfterSeconds: 0 };
}

function pruneExpiredHits(now: number): void {
  if (hits.size < 5_000) {
    return;
  }

  for (const [key, stamps] of hits) {
    const recent = stamps.filter((stamp) => now - stamp < WINDOW_MS);
    if (recent.length === 0) {
      hits.delete(key);
    } else {
      hits.set(key, recent);
    }
  }
}

export function resetRateLimiterForTests(): void {
  hits.clear();
}
