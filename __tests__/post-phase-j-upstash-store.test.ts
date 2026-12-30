import { createUpstashRateLimitStore } from "../backend/middleware/upstashRateLimitStore.js";
import { createDistributedRateLimiter } from "../backend/middleware/security.js";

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

describe("Post-Phase-J: createUpstashRateLimitStore", () => {
  test("throws clearly when URL or token is missing", () => {
    expect(() =>
      createUpstashRateLimitStore({ url: "", token: "abc", fetchImpl: jest.fn() })
    ).toThrow(/UPSTASH_REDIS_REST_URL/);
    expect(() =>
      createUpstashRateLimitStore({
        url: "https://example.upstash.io",
        token: "",
        fetchImpl: jest.fn(),
      })
    ).toThrow(/UPSTASH_REDIS_REST_TOKEN/);
  });

  test("executes atomic INCR + PEXPIRE NX + PTTL pipeline and shares concurrent state", async () => {
    const counters = new Map<string, number>();
    const fetchMock = jest.fn(async (_url: string, init: any) => {
      const commands = JSON.parse(init.body);
      expect(commands[0][0]).toBe("INCR");
      expect(commands[1][0]).toBe("PEXPIRE");
      expect(commands[1][3]).toBe("NX");
      expect(commands[2][0]).toBe("PTTL");

      const key = commands[0][1];
      const next = (counters.get(key) ?? 0) + 1;
      counters.set(key, next);

      return {
        ok: true,
        status: 200,
        json: async () => [{ result: next }, { result: 1 }, { result: 30_000 }],
      };
    });

    const store = createUpstashRateLimitStore({
      url: "https://example.upstash.io/",
      token: "test-token",
      fetchImpl: fetchMock as any,
    });
    const limiter = createDistributedRateLimiter({
      store,
      windowMs: 60_000,
      maxRequests: 2,
    });

    const res1 = createMockRes();
    const res2 = createMockRes();
    const res3 = createMockRes();
    const next = jest.fn();

    await Promise.all([
      limiter({ user: { uid: "u_conc" } }, res1, next),
      limiter({ user: { uid: "u_conc" } }, res2, next),
      limiter({ user: { uid: "u_conc" } }, res3, next),
    ]);

    expect(next).toHaveBeenCalledTimes(2);
    const blocked = [res1, res2, res3].filter((r) =>
      r.status.mock.calls.some((c: number[]) => c[0] === 429)
    );
    expect(blocked).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  test("propagates upstream HTTP errors cleanly so limiter applies failOpen/failClosed", async () => {
    const fetchMock = jest.fn(async () => ({
      ok: false,
      status: 503,
      json: async () => ({}),
    }));
    const store = createUpstashRateLimitStore({
      url: "https://example.upstash.io",
      token: "test-token",
      fetchImpl: fetchMock as any,
    });

    const res = createMockRes();
    const next = jest.fn();
    const closedLimiter = createDistributedRateLimiter({
      store,
      failClosed: true,
    });
    await closedLimiter({ user: { uid: "u_err" } }, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(503);
  });
});
