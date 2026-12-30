/**
 * Zero-dependency Upstash Redis REST adapter implementing the shared
 * `RateLimitStore` contract for `createDistributedRateLimiter`.
 *
 * Uses atomic Redis pipeline (`INCR` + `PEXPIRE NX` + `PTTL`) over HTTPS so
 * multiple backend instances share exact rate-limit counters without extra
 * native Redis dependencies.
 *
 * Environment variables (never commit values):
 *   - UPSTASH_REDIS_REST_URL
 *   - UPSTASH_REDIS_REST_TOKEN
 */
export function createUpstashRateLimitStore({
  url = process.env.UPSTASH_REDIS_REST_URL,
  token = process.env.UPSTASH_REDIS_REST_TOKEN,
  keyPrefix = "nurseai:rl:",
  fetchImpl = globalThis.fetch,
  timeoutMs = 3_000,
} = {}) {
  const baseUrl = typeof url === "string" ? url.replace(/\/+$/, "") : "";
  const authToken = typeof token === "string" ? token.trim() : "";

  if (!baseUrl || !authToken) {
    throw new Error(
      "Upstash rate-limit store requires UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN."
    );
  }

  if (typeof fetchImpl !== "function") {
    throw new Error("No fetch implementation available for Upstash rate-limit store.");
  }

  const safeTimeoutMs =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 3_000;

  return {
    async increment(key, windowMs) {
      const safeWindowMs =
        Number.isFinite(windowMs) && windowMs > 0 ? Math.floor(windowMs) : 60_000;
      const namespacedKey = `${keyPrefix}${key}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), safeTimeoutMs);
      if (typeof timer.unref === "function") timer.unref();

      try {
        const response = await fetchImpl(`${baseUrl}/pipeline`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${authToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            ["INCR", namespacedKey],
            ["PEXPIRE", namespacedKey, String(safeWindowMs), "NX"],
            ["PTTL", namespacedKey],
          ]),
          signal: controller.signal,
        });

        if (!response.ok) {
          throw new Error(`Upstash pipeline HTTP ${response.status}`);
        }

        const results = await response.json();
        if (!Array.isArray(results) || results.length < 3) {
          throw new Error("Malformed Upstash pipeline response");
        }

        const count = Number(results[0]?.result);
        const ttlMs = Number(results[2]?.result);
        if (!Number.isFinite(count) || count < 1) {
          throw new Error("Invalid Upstash INCR result");
        }

        const effectiveTtl =
          Number.isFinite(ttlMs) && ttlMs > 0 ? ttlMs : safeWindowMs;
        return {
          count,
          resetAt: Date.now() + effectiveTtl,
        };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
