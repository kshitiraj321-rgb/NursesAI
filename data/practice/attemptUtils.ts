/**
 * NurseAI — RN-Safe Practice Attempt Utilities
 *
 * Works across all React Native runtimes (Hermes, JSC), Node, and Web
 * without requiring `crypto.randomUUID()` polyfills.
 */

let attemptCounter = 0;

/**
 * Generates a collision-resistant attempt ID without relying on `crypto.randomUUID()`.
 * Format: `<prefix>_<timestampBase36>_<counterBase36>_<randomBase36>`
 */
export function generateAttemptId(prefix: string = "attempt"): string {
  const safePrefix = prefix.trim() || "attempt";
  const timestamp = Date.now().toString(36);
  attemptCounter = (attemptCounter + 1) % 0x1000000;
  const counter = attemptCounter.toString(36);
  const randomPart = Math.random().toString(36).slice(2, 10).padEnd(8, "0");
  return `${safePrefix}_${timestamp}_${counter}_${randomPart}`;
}

/**
 * Computes elapsed whole seconds between `startMs` and `nowMs`, clamped to `>= 0`.
 * Returns `0` for invalid/non-finite timestamps or reversed ranges.
 */
export function computeElapsedSeconds(
  startMs: number,
  nowMs: number = Date.now()
): number {
  if (!Number.isFinite(startMs) || !Number.isFinite(nowMs) || nowMs <= startMs) {
    return 0;
  }
  return Math.round((nowMs - startMs) / 1000);
}

