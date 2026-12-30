/**
 * Zero-dependency Express security middleware helpers (pure ESM).
 *
 * NOTE: `createRateLimiter` is a TEMPORARY single-instance in-memory safeguard.
 * It is NOT production-grade distributed protection. For multi-instance or
 * autoscaled deployments, replace it with a shared store (e.g., Redis) or
 * enforce limits at an API gateway / WAF edge.
 */

const REDACTED = "[REDACTED]";

const SENSITIVE_KEY_PATTERN =
  /(authorization|cookie|set-cookie|token|idtoken|api[_-]?key|secret|password|credential|service[_-]?account)/i;

const SECRET_VALUE_PATTERNS = [
  /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
  /\bsk-[A-Za-z0-9_-]{10,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
];

function defaultRateLimitKey(req) {
  return (
    req?.user?.uid ||
    req?.ip ||
    req?.socket?.remoteAddress ||
    "unknown"
  );
}

/**
 * Creates a temporary single-instance in-memory fixed-window rate limiter.
 *
 * LIMITATION: State lives in local process memory only. Counters reset on
 * restart and are NOT shared across multiple instances. This is NOT
 * production-grade distributed protection.
 *
 * Prunes expired entries periodically to prevent unbounded memory growth.
 *
 * @param {Object} [options]
 * @param {number} [options.windowMs=60000] Window length in milliseconds.
 * @param {number} [options.maxRequests=30] Max requests allowed per key per window.
 * @param {(req: any) => string} [options.keyFn] Function deriving a rate-limit key from req.
 * @param {number} [options.maxTrackedKeys=10000] Soft cap triggering eager pruning.
 * @returns {(req: any, res: any, next: any) => void}
 */
export function createRateLimiter({
  windowMs = 60_000,
  maxRequests = 30,
  keyFn = defaultRateLimitKey,
  maxTrackedKeys = 10_000,
} = {}) {
  const safeWindowMs = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000;
  const safeMaxRequests =
    Number.isFinite(maxRequests) && maxRequests > 0 ? Math.floor(maxRequests) : 30;
  const hits = new Map();
  let lastPruneAt = Date.now();

  function pruneExpired(now) {
    for (const [key, entry] of hits.entries()) {
      if (now >= entry.resetAt) {
        hits.delete(key);
      }
    }
    lastPruneAt = now;
  }

  return function rateLimiterMiddleware(req, res, next) {
    const now = Date.now();

    if (now - lastPruneAt >= safeWindowMs || hits.size >= maxTrackedKeys) {
      pruneExpired(now);
    }

    const rawKey = keyFn(req);
    const key = typeof rawKey === "string" && rawKey.length > 0 ? rawKey : "unknown";

    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + safeWindowMs };
      hits.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, safeMaxRequests - entry.count);
    res.setHeader?.("X-RateLimit-Limit", String(safeMaxRequests));
    res.setHeader?.("X-RateLimit-Remaining", String(remaining));

    if (entry.count > safeMaxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader?.("Retry-After", String(retryAfterSeconds));
      return res.status(429).json({
        error: "Too many requests. Please try again later.",
        retryAfterSeconds,
      });
    }

    return next();
  };
}

/**
 * Creates a process-local fixed-window store implementing the shared
 * `RateLimitStore` contract (`increment(key, windowMs) => Promise<{ count, resetAt }>`).
 * Suitable for tests and single-instance staging; swap for a Redis/Upstash/edge
 * adapter implementing the same method for multi-instance production.
 */
export function createMemoryRateLimitStore({ maxTrackedKeys = 10_000 } = {}) {
  const hits = new Map();
  let lastPruneAt = Date.now();

  return {
    async increment(key, windowMs) {
      const now = Date.now();
      const safeWindowMs = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000;

      if (now - lastPruneAt >= safeWindowMs || hits.size >= maxTrackedKeys) {
        for (const [k, entry] of hits.entries()) {
          if (now >= entry.resetAt) hits.delete(k);
        }
        lastPruneAt = now;
      }

      let entry = hits.get(key);
      if (!entry || now >= entry.resetAt) {
        entry = { count: 0, resetAt: now + safeWindowMs };
        hits.set(key, entry);
      }

      entry.count += 1;
      return { count: entry.count, resetAt: entry.resetAt };
    },
  };
}

/**
 * Pluggable distributed-ready rate limiter (Phase C).
 * Accepts any async shared store implementing:
 *   `increment(key: string, windowMs: number): Promise<{ count: number; resetAt: number }>`
 */
export function createDistributedRateLimiter({
  store = createMemoryRateLimitStore(),
  windowMs = 60_000,
  maxRequests = 30,
  keyFn = defaultRateLimitKey,
  failClosed = false,
  logger = null,
} = {}) {
  const safeWindowMs = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000;
  const safeMaxRequests =
    Number.isFinite(maxRequests) && maxRequests > 0 ? Math.floor(maxRequests) : 30;

  return async function distributedRateLimiterMiddleware(req, res, next) {
    const rawKey = keyFn(req);
    const key = typeof rawKey === "string" && rawKey.length > 0 ? rawKey : "unknown";

    try {
      const { count, resetAt } = await store.increment(key, safeWindowMs);
      const now = Date.now();
      const remaining = Math.max(0, safeMaxRequests - count);
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));

      res.setHeader?.("X-RateLimit-Limit", String(safeMaxRequests));
      res.setHeader?.("X-RateLimit-Remaining", String(remaining));

      if (count > safeMaxRequests) {
        res.setHeader?.("Retry-After", String(retryAfterSeconds));
        return res.status(429).json({
          error: "Too many requests. Please try again later.",
          retryAfterSeconds,
        });
      }

      return next();
    } catch (err) {
      if (logger && typeof logger.warn === "function") {
        logger.warn("rate_limit_store_error", { err, failClosed });
      }
      if (failClosed) {
        return res.status(503).json({
          error: "Service temporarily unavailable. Please try again shortly.",
        });
      }
      return next();
    }
  };
}

/**
 * Creates a middleware that enforces a per-request timeout and returns HTTP 504 JSON
 * if the response has not yet sent headers when the deadline expires.
 *
 * @param {number} [timeoutMs=30000] Timeout duration in milliseconds.
 * @returns {(req: any, res: any, next: any) => void}
 */
export function createRequestTimeout(timeoutMs = 30_000) {
  const safeTimeoutMs =
    Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 30_000;

  return function requestTimeoutMiddleware(req, res, next) {
    let completed = false;

    const clear = () => {
      if (!completed) {
        completed = true;
        clearTimeout(timer);
      }
    };

    const timer = setTimeout(() => {
      if (completed) return;
      completed = true;
      if (!res.headersSent) {
        res.status(504).json({
          error: "Request timed out. Please try again.",
        });
      }
    }, safeTimeoutMs);

    if (typeof timer.unref === "function") {
      timer.unref();
    }

    res.on?.("finish", clear);
    res.on?.("close", clear);

    next();
  };
}

/**
 * Returns a safe, client-facing error message for HTTP 500 responses.
 * Never leaks raw `err.message`, stack traces, tokens, or secret material.
 *
 * @param {unknown} err
 * @param {string} [fallback="Internal server error. Please try again later."]
 * @returns {string}
 */
export function sanitizeErrorMessage(
  err,
  fallback = "Internal server error. Please try again later."
) {
  void err;
  return typeof fallback === "string" && fallback.trim().length > 0
    ? fallback.trim()
    : "Internal server error. Please try again later.";
}

function redactString(value) {
  let output = value;
  for (const pattern of SECRET_VALUE_PATTERNS) {
    output = output.replace(pattern, REDACTED);
  }
  return output;
}

function sanitizeForLog(value, seen = new WeakSet(), depth = 0) {
  if (depth > 6) {
    return "[Truncated]";
  }
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return redactString(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value !== "object") {
    return String(value);
  }
  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);

  if (value instanceof Error) {
    return {
      name: value.name || "Error",
      message: redactString(value.message || ""),
    };
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLog(item, seen, depth + 1));
  }

  const sanitized = {};
  for (const [key, entryValue] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) {
      sanitized[key] = REDACTED;
    } else {
      sanitized[key] = sanitizeForLog(entryValue, seen, depth + 1);
    }
  }
  return sanitized;
}

/**
 * Creates a structured JSON logger that automatically redacts authorization headers,
 * API keys, tokens, cookies, passwords, and service account credentials.
 *
 * @param {Object} [options]
 * @param {string} [options.service="nursesai-backend"] Service label included in entries.
 * @param {{ log?: Function, warn?: Function, error?: Function }} [options.sink=console]
 */
export function createSafeLogger({
  service = "nursesai-backend",
  sink = console,
} = {}) {
  function emit(level, event, meta) {
    const entry = {
      timestamp: new Date().toISOString(),
      level,
      service,
      event: typeof event === "string" ? redactString(event) : "log",
    };

    if (meta !== undefined) {
      entry.meta = sanitizeForLog(meta);
    }

    const serialized = JSON.stringify(entry);
    if (level === "error" && typeof sink.error === "function") {
      sink.error(serialized);
    } else if (level === "warn" && typeof sink.warn === "function") {
      sink.warn(serialized);
    } else if (typeof sink.log === "function") {
      sink.log(serialized);
    }
  }

  return {
    info(event, meta) {
      emit("info", event, meta);
    },
    warn(event, meta) {
      emit("warn", event, meta);
    },
    error(event, meta) {
      emit("error", event, meta);
    },
  };
}
