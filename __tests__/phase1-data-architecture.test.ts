// Mock firebase before importing repository
jest.mock("../firebase", () => ({
  db: {},
  auth: {},
}));

import {
  DEFAULT_DAILY_GOAL,
  getCalendarDayDiff,
  normalizeRetentionState,
  updateRetention,
  type RetentionState,
} from "../data/practice/retention";
import {
  computeElapsedSeconds,
  generateAttemptId,
} from "../data/practice/attemptUtils";
import { practiceRepository } from "../data/practice/repository";
import type { PracticeSessionResult } from "../data/types/practice";
import {
  buildLegacyMistakeDoc,
  type LegacyMistakeDocInput,
} from "../utils/hash";

describe("Phase 1: data/practice/retention", () => {
  describe("getCalendarDayDiff", () => {
    test("returns 0 for the same calendar day", () => {
      expect(getCalendarDayDiff("2026-12-30", "2026-12-30")).toBe(0);
    });

    test("returns 1 for consecutive days including month/year boundaries", () => {
      expect(getCalendarDayDiff("2026-12-29", "2026-12-30")).toBe(1);
      expect(getCalendarDayDiff("2026-12-31", "2027-01-01")).toBe(1);
    });

    test("returns day difference for gaps > 1 day", () => {
      expect(getCalendarDayDiff("2026-12-20", "2026-12-30")).toBe(10);
      expect(getCalendarDayDiff("2026-12-28", "2026-12-30")).toBe(2);
    });

    test("returns 0 for invalid or unparseable inputs", () => {
      expect(getCalendarDayDiff("", "2026-12-30")).toBe(0);
      expect(getCalendarDayDiff("2026-12-30", "")).toBe(0);
      expect(getCalendarDayDiff("not-a-date", "2026-12-30")).toBe(0);
      expect(getCalendarDayDiff("2026-12-30", "also-invalid")).toBe(0);
    });
  });

  describe("normalizeRetentionState", () => {
    const today = "2026-12-30";

    test("populates safe defaults when raw state is null or undefined", () => {
      expect(normalizeRetentionState(null, today)).toEqual({
        dailyGoal: DEFAULT_DAILY_GOAL,
        todayProgress: 0,
        lastActiveDate: today,
        streak: 0,
        completedToday: {},
      });

      expect(normalizeRetentionState(undefined, today, 15)).toEqual({
        dailyGoal: 15,
        todayProgress: 0,
        lastActiveDate: today,
        streak: 0,
        completedToday: {},
      });
    });

    test("sanitizes malformed numeric, string, and map fields", () => {
      const malformed = {
        dailyGoal: -5,
        todayProgress: Number.NaN,
        streak: Number.POSITIVE_INFINITY,
        lastActiveDate: "   ",
        completedToday: {
          validTopic: true,
          falseTopic: false,
        },
      } as unknown as Partial<RetentionState>;

      expect(normalizeRetentionState(malformed, today, 0)).toEqual({
        dailyGoal: DEFAULT_DAILY_GOAL,
        todayProgress: 0,
        lastActiveDate: today,
        streak: 0,
        completedToday: { validTopic: true },
      });
    });

    test("preserves valid fields and trims lastActiveDate", () => {
      const raw: Partial<RetentionState> = {
        dailyGoal: 12.9,
        todayProgress: 4,
        streak: 3.7,
        lastActiveDate: " 2026-12-29 ",
        completedToday: { quiz1: true },
      };

      expect(normalizeRetentionState(raw, today)).toEqual({
        dailyGoal: 12,
        todayProgress: 4,
        streak: 3,
        lastActiveDate: "2026-12-29",
        completedToday: { quiz1: true },
      });
    });
  });

  describe("updateRetention", () => {
    const today = "2026-12-30";

    test("handles first-ever activity without existing state", () => {
      const result = updateRetention(null, {
        activityId: "topic_cardio",
        progressDelta: 4,
        todayString: today,
      });

      expect(result.streakIncremented).toBe(false);
      expect(result.progressAdded).toBe(4);
      expect(result.alreadyCompleted).toBe(false);
      expect(result.streakReset).toBe(false);
      expect(result.next).toEqual({
        dailyGoal: DEFAULT_DAILY_GOAL,
        todayProgress: 4,
        lastActiveDate: today,
        streak: 0,
        completedToday: { topic_cardio: true },
      });
    });

    test("increments streak exactly once when daily goal is reached", () => {
      const initial: RetentionState = {
        dailyGoal: 10,
        todayProgress: 6,
        lastActiveDate: today,
        streak: 2,
        completedToday: { act_1: true },
      };

      const crossing = updateRetention(initial, {
        activityId: "act_2",
        progressDelta: 5,
        todayString: today,
      });

      expect(crossing.streakIncremented).toBe(true);
      expect(crossing.progressAdded).toBe(5);
      expect(crossing.alreadyCompleted).toBe(false);
      expect(crossing.next.todayProgress).toBe(11);
      expect(crossing.next.streak).toBe(3);

      const extra = updateRetention(crossing.next, {
        activityId: "act_3",
        progressDelta: 10,
        todayString: today,
      });

      expect(extra.streakIncremented).toBe(false);
      expect(extra.progressAdded).toBe(10);
      expect(extra.alreadyCompleted).toBe(false);
      expect(extra.next.todayProgress).toBe(21);
      expect(extra.next.streak).toBe(3);
    });

    test("is idempotent for duplicate same-day activityId", () => {
      const initial: RetentionState = {
        dailyGoal: 10,
        todayProgress: 5,
        lastActiveDate: today,
        streak: 1,
        completedToday: { act_dup: true },
      };

      const duplicate = updateRetention(initial, {
        activityId: "act_dup",
        progressDelta: 10,
        todayString: today,
      });

      expect(duplicate.alreadyCompleted).toBe(true);
      expect(duplicate.progressAdded).toBe(0);
      expect(duplicate.streakIncremented).toBe(false);
      expect(duplicate.streakReset).toBe(false);
      expect(duplicate.next).toEqual(initial);
    });

    test("resets daily progress on consecutive day while preserving streak", () => {
      const yesterdayState: RetentionState = {
        dailyGoal: 10,
        todayProgress: 12,
        lastActiveDate: "2026-12-29",
        streak: 4,
        completedToday: { old_act: true },
      };

      const result = updateRetention(yesterdayState, {
        activityId: "new_act",
        progressDelta: 3,
        todayString: today,
      });

      expect(result.streakReset).toBe(false);
      expect(result.streakIncremented).toBe(false);
      expect(result.next).toEqual({
        dailyGoal: 10,
        todayProgress: 3,
        lastActiveDate: today,
        streak: 4,
        completedToday: { new_act: true },
      });
    });

    test("resets streak to 0 on day-gap > 1 and increments to 1 if goal is hit", () => {
      const staleState: RetentionState = {
        dailyGoal: 5,
        todayProgress: 5,
        lastActiveDate: "2026-12-25",
        streak: 7,
        completedToday: { stale_act: true },
      };

      const belowGoal = updateRetention(staleState, {
        activityId: "comeback_small",
        progressDelta: 2,
        todayString: today,
      });

      expect(belowGoal.streakReset).toBe(true);
      expect(belowGoal.streakIncremented).toBe(false);
      expect(belowGoal.next.streak).toBe(0);
      expect(belowGoal.next.todayProgress).toBe(2);
      expect(belowGoal.next.lastActiveDate).toBe(today);
      expect(belowGoal.next.completedToday).toEqual({ comeback_small: true });

      const hitsGoal = updateRetention(staleState, {
        activityId: "comeback_full",
        progressDelta: 5,
        todayString: today,
      });

      expect(hitsGoal.streakReset).toBe(true);
      expect(hitsGoal.streakIncremented).toBe(true);
      expect(hitsGoal.next.streak).toBe(1);
      expect(hitsGoal.next.todayProgress).toBe(5);
    });

    test("never mutates the input state object or completedToday map", () => {
      const input: RetentionState = {
        dailyGoal: 10,
        todayProgress: 4,
        lastActiveDate: "2026-12-29",
        streak: 3,
        completedToday: { existing_act: true },
      };
      const snapshot = JSON.parse(JSON.stringify(input));

      const result = updateRetention(input, {
        activityId: "new_act",
        progressDelta: 6,
        todayString: today,
      });

      expect(input).toEqual(snapshot);
      expect(result.next).not.toBe(input);
      expect(result.next.completedToday).not.toBe(input.completedToday);
    });
  });
});

describe("Phase 1: data/practice/attemptUtils", () => {
  describe("generateAttemptId", () => {
    test("returns unique non-empty prefixed strings without calling crypto.randomUUID", () => {
      const originalCrypto = globalThis.crypto;
      const randomUuidSpy = jest.fn(() => {
        throw new Error("crypto.randomUUID must not be called");
      });

      Object.defineProperty(globalThis, "crypto", {
        value: { ...(originalCrypto ?? {}), randomUUID: randomUuidSpy },
        configurable: true,
        writable: true,
      });

      try {
        const ids = new Set<string>();
        for (let i = 0; i < 100; i++) {
          const id = generateAttemptId("prac");
          expect(id.length).toBeGreaterThan(0);
          expect(id.startsWith("prac_")).toBe(true);
          ids.add(id);
        }
        expect(ids.size).toBe(100);
        expect(randomUuidSpy).not.toHaveBeenCalled();

        const defaultId = generateAttemptId();
        expect(defaultId.startsWith("attempt_")).toBe(true);

        const blankPrefixId = generateAttemptId("   ");
        expect(blankPrefixId.startsWith("attempt_")).toBe(true);
      } finally {
        Object.defineProperty(globalThis, "crypto", {
          value: originalCrypto,
          configurable: true,
          writable: true,
        });
      }
    });
  });

  describe("computeElapsedSeconds", () => {
    test("computes rounded elapsed seconds for normal positive intervals", () => {
      expect(computeElapsedSeconds(1000, 1000)).toBe(0);
      expect(computeElapsedSeconds(1000, 6400)).toBe(5);
      expect(computeElapsedSeconds(1000, 6600)).toBe(6);
      expect(computeElapsedSeconds(0, 12500)).toBe(13);
    });

    test("returns 0 for negative or reversed timestamps", () => {
      expect(computeElapsedSeconds(5000, 1000)).toBe(0);
      expect(computeElapsedSeconds(100, 99)).toBe(0);
    });

    test("returns 0 for NaN or Infinity inputs", () => {
      expect(computeElapsedSeconds(Number.NaN, 5000)).toBe(0);
      expect(computeElapsedSeconds(1000, Number.NaN)).toBe(0);
      expect(computeElapsedSeconds(Number.POSITIVE_INFINITY, 5000)).toBe(0);
      expect(computeElapsedSeconds(1000, Number.POSITIVE_INFINITY)).toBe(0);
      expect(computeElapsedSeconds(Number.NEGATIVE_INFINITY, 5000)).toBe(0);
      expect(computeElapsedSeconds(1000, Number.NEGATIVE_INFINITY)).toBe(0);
    });
  });
});

describe("Phase 1: data/practice/repository reactivity", () => {
  const sampleResult: PracticeSessionResult = {
    mode: "MCQ",
    totalQuestions: 5,
    attemptedQuestions: 5,
    correctAnswers: 4,
    incorrectAnswers: 1,
    scorePercent: 80,
    questionIds: ["q1", "q2", "q3", "q4", "q5"],
    incorrectQuestionIds: ["q3"],
    startedAt: "2026-12-30T09:58:00.000Z",
    completedAt: "2026-12-30T10:00:00.000Z",
    persistenceStatus: "ALL_ATTEMPTS_PERSISTED",
  };

  beforeEach(() => {
    practiceRepository.clearLocalCache();
  });

  test("subscribe receives notifications on session & cache mutations and stops after unsubscribe", () => {
    const listener = jest.fn();
    const unsubscribe = practiceRepository.subscribe(listener);

    practiceRepository.setLatestSessionResult(sampleResult);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(practiceRepository.getLatestSessionResult()).toEqual(sampleResult);

    practiceRepository.clearLatestSessionResult();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(practiceRepository.getLatestSessionResult()).toBeNull();

    practiceRepository.clearLocalCache();
    expect(listener).toHaveBeenCalledTimes(3);

    unsubscribe();

    practiceRepository.setLatestSessionResult(sampleResult);
    practiceRepository.clearLatestSessionResult();
    practiceRepository.clearLocalCache();
    expect(listener).toHaveBeenCalledTimes(3);
  });

  test("getCacheVersion increments monotonically on mutations", () => {
    const v0 = practiceRepository.getCacheVersion();

    practiceRepository.setLatestSessionResult(sampleResult);
    const v1 = practiceRepository.getCacheVersion();

    practiceRepository.clearLatestSessionResult();
    const v2 = practiceRepository.getCacheVersion();

    practiceRepository.clearLocalCache();
    const v3 = practiceRepository.getCacheVersion();

    expect(v1).toBeGreaterThan(v0);
    expect(v2).toBeGreaterThan(v1);
    expect(v3).toBeGreaterThan(v2);
  });

  test("a throwing subscriber does not break other subscribers", () => {
    const throwingListener = jest.fn(() => {
      throw new Error("subscriber failure");
    });
    const healthyListener = jest.fn();

    const unsubThrowing = practiceRepository.subscribe(throwingListener);
    const unsubHealthy = practiceRepository.subscribe(healthyListener);

    try {
      expect(() => {
        practiceRepository.setLatestSessionResult(sampleResult);
      }).not.toThrow();

      expect(throwingListener).toHaveBeenCalledTimes(1);
      expect(healthyListener).toHaveBeenCalledTimes(1);
    } finally {
      unsubThrowing();
      unsubHealthy();
    }
  });
});

describe("Phase 1: utils/hash buildLegacyMistakeDoc", () => {
  const baseInput: LegacyMistakeDocInput = {
    question: "Which electrolyte imbalance causes peaked T waves?",
    options: ["Hypokalemia", "Hyperkalemia", "Hyponatremia", "Hypocalcemia"],
    answer: "Hyperkalemia",
    explanation: "Hyperkalemia alters cardiac repolarization.",
    year: 2024,
    topic: "Electrolytes",
    sourceType: "pyq",
    subject: "Medical-Surgical Nursing",
    mistakeCountIncrement: { __op: "increment", by: 1 },
    serverTimestampValue: { __op: "serverTimestamp" },
  };

  test("includes createdAt when isExisting is false", () => {
    const doc = buildLegacyMistakeDoc(baseInput, false);

    expect(doc.createdAt).toBe(baseInput.serverTimestampValue);
    expect(doc.lastFailedAt).toBe(baseInput.serverTimestampValue);
    expect(doc.mistakeCount).toBe(baseInput.mistakeCountIncrement);
    expect(doc.mastered).toBe(false);
    expect(doc.explanation).toBe(baseInput.explanation);
    expect(doc.year).toBe(baseInput.year);
  });

  test("omits createdAt when isExisting is true", () => {
    const doc = buildLegacyMistakeDoc(baseInput, true);

    expect(Object.prototype.hasOwnProperty.call(doc, "createdAt")).toBe(false);
    expect(doc.lastFailedAt).toBe(baseInput.serverTimestampValue);
    expect(doc.mistakeCount).toBe(baseInput.mistakeCountIncrement);
    expect(doc.mastered).toBe(false);
  });

  test("omits optional explanation and year when undefined", () => {
    const minimalInput: LegacyMistakeDocInput = {
      ...baseInput,
      explanation: undefined,
      year: undefined,
    };

    const doc = buildLegacyMistakeDoc(minimalInput, false);

    expect(Object.prototype.hasOwnProperty.call(doc, "explanation")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(doc, "year")).toBe(false);
    expect(doc.createdAt).toBe(minimalInput.serverTimestampValue);
  });
});
