export function syncServerClock(serverTime) {
  const epochMs = Date.parse(serverTime);
  return Number.isFinite(epochMs) ? { epochMs, receivedAt: performance.now() } : null;
}

export function readServerClock(clock) {
  return clock ? clock.epochMs + (performance.now() - clock.receivedAt) : null;
}
