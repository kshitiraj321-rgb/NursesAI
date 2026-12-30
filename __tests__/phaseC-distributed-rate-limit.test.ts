import {
  createDistributedRateLimiter,
  createMemoryRateLimitStore,
} from "../backend/middleware/security.js";

function createMockRes() {
  const headers: Record<string, string> = {};
  return {
    headers,
    setHeader: jest.fn((k: string, v: string) => {
      headers[k] = v;
    }),
    status: jest.fn(function (this: any, code: number) {
      this.statusCode = code;
      return this;
    }),
    json: jest.fn(function (this: any, body: unknown) {
      this.body = body;
      return this;
    }),
  };
}

describe("Phase C: createDistributedRateLimiter", () => {
  test("shares state across two limiter instances using the same store", async () => {
    const sharedStore = createMemoryRateLimitStore();
    const limiterA = createDistributedRateLimiter({
      store: sharedStore,
      windowMs: 10_000,
      maxRequests: 2,
    });
    const limiterB = createDistributedRateLimiter({
      store: sharedStore,
      windowMs: 10_000,
      maxRequests: 2,
    });

    const req = { user: { uid: "u_shared" } };
    const next = jest.fn();

    await limiterA(req, createMockRes(), next);
    await limiterB(req, createMockRes(), next);
    expect(next).toHaveBeenCalledTimes(2);

    const blocked = createMockRes();
    await limiterA(req, blocked, next);
    expect(blocked.status).toHaveBeenCalledWith(429);
    expect(next).toHaveBeenCalledTimes(2);
  });

  test("fails open by default and returns 503 when failClosed is true", async () => {
    const brokenStore = {
      async increment() {
        throw new Error("Redis unavailable");
      },
    };
    const nextOpen = jest.fn();
    const openLimiter = createDistributedRateLimiter({
      store: brokenStore,
      failClosed: false,
    });
    await openLimiter({ user: { uid: "u1" } }, createMockRes(), nextOpen);
    expect(nextOpen).toHaveBeenCalledTimes(1);

    const nextClosed = jest.fn();
    const closedLimiter = createDistributedRateLimiter({
      store: brokenStore,
      failClosed: true,
    });
    const res = createMockRes();
    await closedLimiter({ user: { uid: "u1" } }, res, nextClosed);
    expect(nextClosed).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
  });
});
