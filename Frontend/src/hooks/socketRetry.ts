/**
 * Exponential backoff delays (ms) for retrying short-lived socket token acquisition
 * when transient network or gateway errors prevent opening the Socket.IO connection.
 */
export const SOCKET_TOKEN_RETRY_DELAYS_MS = [1000, 2000, 4000, 8000, 15000, 30000] as const;

export function getSocketTokenRetryDelayMs(attempt: number): number {
  const safeAttempt = Number.isFinite(attempt) ? Math.floor(attempt) : 0;
  const idx = Math.max(0, Math.min(safeAttempt, SOCKET_TOKEN_RETRY_DELAYS_MS.length - 1));
  return SOCKET_TOKEN_RETRY_DELAYS_MS[idx];
}
