import { EventEmitter } from "events";
import * as fs from "fs";
import * as path from "path";
import { API_BASE_URL, getApiUrl } from "../utils/config";
import {
  createRateLimiter,
  createRequestTimeout,
  createSafeLogger,
  sanitizeErrorMessage,
} from "../backend/middleware/security.js";

function createMockRes() {
  const emitter = new EventEmitter();
  const headers: Record<string, string> = {};
  const res: any = Object.assign(emitter, {
    headersSent: false,
    statusCode: 200,
    setHeader: jest.fn((name: string, value: string) => {
      headers[name] = value;
    }),
    getHeader: (name: string) => headers[name],
    status: jest.fn(function (this: any, code: number) {
      this.statusCode = code;
      return this;
    }),
    json: jest.fn(function (this: any, body: unknown) {
      this.headersSent = true;
      this.body = body;
      return this;
    }),
  });
  return res;
}

describe("Phase 3: utils/config", () => {
  test("API_BASE_URL is non-empty and has no trailing slash", () => {
    expect(API_BASE_URL.length).toBeGreaterThan(0);
    expect(API_BASE_URL.endsWith("/")).toBe(false);
  });

  test("getApiUrl normalizes leading and missing slashes cleanly", () => {
    expect(getApiUrl("/ask")).toBe(`${API_BASE_URL}/ask`);
    expect(getApiUrl("ask")).toBe(`${API_BASE_URL}/ask`);
    expect(getApiUrl("///ask-v2")).toBe(`${API_BASE_URL}/ask-v2`);
    expect(getApiUrl("   ")).toBe(API_BASE_URL);
  });
});

describe("Phase 3: backend/middleware/security", () => {
  describe("createRateLimiter", () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date("2026-12-30T12:00:00.000Z"));
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    test("allows up to maxRequests, returns 429 JSON + Retry-After when exceeded, and resets after window", () => {
      const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 2 });
      const req = { user: { uid: "u1" }, ip: "127.0.0.1" };
      const next = jest.fn();

      const res1 = createMockRes();
      limiter(req, res1, next);
      expect(next).toHaveBeenCalledTimes(1);
      expect(res1.getHeader("X-RateLimit-Remaining")).toBe("1");

      const res2 = createMockRes();
      limiter(req, res2, next);
      expect(next).toHaveBeenCalledTimes(2);
      expect(res2.getHeader("X-RateLimit-Remaining")).toBe("0");

      const res3 = createMockRes();
      limiter(req, res3, next);
      expect(next).toHaveBeenCalledTimes(2);
      expect(res3.status).toHaveBeenCalledWith(429);
      expect(res3.getHeader("Retry-After")).toBeDefined();
      expect(res3.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.any(String),
          retryAfterSeconds: expect.any(Number),
        })
      );

      // Advance past window expiry
      jest.advanceTimersByTime(10_001);

      const res4 = createMockRes();
      limiter(req, res4, next);
      expect(next).toHaveBeenCalledTimes(3);
    });

    test("keys separately by user uid and IP", () => {
      const limiter = createRateLimiter({ windowMs: 10_000, maxRequests: 1 });
      const next = jest.fn();

      limiter({ user: { uid: "userA" }, ip: "10.0.0.1" }, createMockRes(), next);
      limiter({ user: { uid: "userB" }, ip: "10.0.0.1" }, createMockRes(), next);
      limiter({ ip: "10.0.0.2" }, createMockRes(), next);
      expect(next).toHaveBeenCalledTimes(3);

      const blocked = createMockRes();
      limiter({ user: { uid: "userA" }, ip: "10.0.0.1" }, blocked, next);
      expect(blocked.status).toHaveBeenCalledWith(429);
      expect(next).toHaveBeenCalledTimes(3);
    });
  });

  describe("createRequestTimeout", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    test("cleans up timer on finish so 504 is never sent after completion", () => {
      const middleware = createRequestTimeout(5_000);
      const res = createMockRes();
      const next = jest.fn();

      middleware({}, res, next);
      expect(next).toHaveBeenCalledTimes(1);

      res.emit("finish");
      jest.advanceTimersByTime(10_000);

      expect(res.status).not.toHaveBeenCalled();
      expect(res.json).not.toHaveBeenCalled();
    });

    test("returns 504 JSON if request exceeds timeout before headers are sent", () => {
      const middleware = createRequestTimeout(2_000);
      const res = createMockRes();
      const next = jest.fn();

      middleware({}, res, next);
      jest.advanceTimersByTime(2_001);

      expect(res.status).toHaveBeenCalledWith(504);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ error: expect.any(String) })
      );
    });
  });

  describe("sanitizeErrorMessage", () => {
    test("never leaks raw err.message, stack traces, or secret-looking strings", () => {
      const leakyError = new Error(
        "Failed calling upstream with sk-secret1234567890abcdef and Bearer eyJhbGciOiJIUzI1NiJ9.abc.def"
      );
      leakyError.stack = "Error: secret\n    at internal/path.js:10:5";

      const result = sanitizeErrorMessage(leakyError);
      expect(result).toBe("Internal server error. Please try again later.");
      expect(result).not.toContain("sk-secret");
      expect(result).not.toContain("Bearer");
      expect(result).not.toContain("internal/path.js");
      expect(sanitizeErrorMessage(leakyError, "Custom safe error.")).toBe(
        "Custom safe error."
      );
    });
  });

  describe("createSafeLogger", () => {
    test("redacts authorization headers, token, and apiKey fields from logged JSON", () => {
      const sink = {
        log: jest.fn(),
        warn: jest.fn(),
        error: jest.fn(),
      };
      const logger = createSafeLogger({ service: "test-svc", sink });

      logger.info("request_received", {
        uid: "u_123",
        headers: {
          authorization: "Bearer secret-jwt-token-value",
          "x-api-key": "sk-testkey1234567890",
        },
        idToken: "raw-id-token-value",
        apiKey: "AIzaSyDummyKeyValue123456789012345",
        note: "Header was Bearer another-secret-token",
      });

      expect(sink.log).toHaveBeenCalledTimes(1);
      const parsed = JSON.parse(sink.log.mock.calls[0][0]);
      expect(parsed.service).toBe("test-svc");
      expect(parsed.level).toBe("info");
      expect(parsed.event).toBe("request_received");
      expect(parsed.meta.uid).toBe("u_123");
      expect(parsed.meta.headers.authorization).toBe("[REDACTED]");
      expect(parsed.meta.headers["x-api-key"]).toBe("[REDACTED]");
      expect(parsed.meta.idToken).toBe("[REDACTED]");
      expect(parsed.meta.apiKey).toBe("[REDACTED]");
      expect(parsed.meta.note).not.toContain("another-secret-token");
    });
  });
});

describe("Phase 3/5.1B: firestore.rules static contract", () => {
  // NOTE: Live Firebase Rules Emulator execution is UNVERIFIED in this sandbox
  // (no Java JDK / firebase-tools / emulator binary installed). This test verifies
  // the hardened per-collection rules file statically only.
  test("enforces rules_version = '2', per-collection ownership, immutability, and default deny", () => {
    const rulesPath = path.resolve(__dirname, "..", "firestore.rules");
    expect(fs.existsSync(rulesPath)).toBe(true);

    const content = fs.readFileSync(rulesPath, "utf8");
    expect(content).toMatch(/rules_version\s*=\s*'2'/);
    expect(content).toContain("function isOwner(userId)");
    expect(content).toMatch(/request\.auth\s*!=\s*null\s*&&\s*request\.auth\.uid\s*==\s*userId/);
    expect(content).toContain("function hasMatchingUserId(userId)");
    expect(content).toContain("request.resource.data.userId == userId");

    // All 9 known collections/documents explicitly governed
    for (const matchPath of [
      "match /attempts/{attemptId}",
      "match /mistakes/{conceptId}",
      "match /mastery/{conceptId}",
      "match /meta/retention",
      "match /quizResults/{resultId}",
      "match /messages/{messageId}",
      "match /feedback/{feedbackId}",
      "match /topicProgress/{topicId}",
      "match /mistakeBank/{mistakeId}",
    ]) {
      expect(content).toContain(matchPath);
    }

    // Wildcard user subtree removed in favor of explicit per-collection rules
    expect(content).not.toContain("match /users/{userId}/{document=**}");

    // Append-only and no-client-delete invariants
    expect(content).toContain("allow update, delete: if false;");
    expect(content).toContain("allow delete: if false;");
    expect(content).toContain("request.resource.data.userId == resource.data.userId");
    expect(content).toContain("request.resource.data.conceptId == resource.data.conceptId");

    // Explicit default deny for unknown paths/subcollections
    expect(content).toContain("match /{document=**}");
    expect(content).toMatch(/allow\s+read,\s*write:\s*if\s+false;/);
  });
});
