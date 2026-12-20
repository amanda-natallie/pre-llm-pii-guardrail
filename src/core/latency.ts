export function roundLatencyMs(elapsedMs: number): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
    return 0;
  }
  return Math.round(elapsedMs * 100) / 100;
}
