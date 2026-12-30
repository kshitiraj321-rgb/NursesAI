import { initConceptMastery, processAttempt } from "../data/practice/masteryEngine";
import { createMistakeRecord, updateMistakeRecord } from "../data/practice/mistakeBank";
import { updateRetention } from "../data/practice/retention";

describe("Phase E: Adaptive Learning & Edge-Case Verification", () => {
  test("promotes mastery to MASTERED after exactly 3 consecutive correct answers", () => {
    let m = initConceptMastery("u1", "c1", "t1", "s1");
    expect(m.state).toBe("UNSEEN");

    m = processAttempt(m, true, "2026-12-30T10:00:00.000Z");
    expect(m.state).toBe("IMPROVING");
    expect(m.consecutiveCorrect).toBe(1);

    m = processAttempt(m, true, "2026-12-30T10:01:00.000Z");
    expect(m.state).toBe("IMPROVING");
    expect(m.consecutiveCorrect).toBe(2);

    m = processAttempt(m, true, "2026-12-30T10:02:00.000Z");
    expect(m.state).toBe("MASTERED");
    expect(m.consecutiveCorrect).toBe(3);
    expect(m.nextReviewAt).toBeDefined();
  });

  test("failure drops MASTERED concept back to WEAK and resets streak", () => {
    let m = initConceptMastery("u1", "c1", "t1", "s1");
    m = processAttempt(m, true, "2026-12-30T10:00:00.000Z");
    m = processAttempt(m, true, "2026-12-30T10:01:00.000Z");
    m = processAttempt(m, true, "2026-12-30T10:02:00.000Z");
    expect(m.state).toBe("MASTERED");

    m = processAttempt(m, false, "2026-12-30T10:03:00.000Z");
    expect(m.state).toBe("WEAK");
    expect(m.consecutiveCorrect).toBe(0);
    expect(m.totalAttempts).toBe(4);
    expect(m.correctAttempts).toBe(3);
  });

  test("mistake resolves only after 2 consecutive correct attempts", () => {
    let mk = createMistakeRecord("u1", "c1", "t1", "q1", "2026-12-30T10:00:00.000Z");
    expect(mk.status).toBe("ACTIVE");

    mk = updateMistakeRecord(mk, true, "q1", "2026-12-30T10:01:00.000Z");
    expect(mk.status).toBe("IMPROVING");

    mk = updateMistakeRecord(mk, false, "q1", "2026-12-30T10:02:00.000Z");
    expect(mk.status).toBe("ACTIVE");
    expect(mk.failureCount).toBe(2);
    expect(mk.consecutiveCorrect).toBe(0);

    mk = updateMistakeRecord(mk, true, "q1", "2026-12-30T10:03:00.000Z");
    expect(mk.status).toBe("IMPROVING");
    mk = updateMistakeRecord(mk, true, "q1", "2026-12-30T10:04:00.000Z");
    expect(mk.status).toBe("RESOLVED");
    expect(mk.resolvedAt).toBeDefined();
  });

  test("retention rollover resets streak after >1 day gap without duplicating same-day completion", () => {
    const day1 = updateRetention(null, {
      activityId: "practice_MCQ_general",
      progressDelta: 10,
      todayString: "2026-12-20",
    });
    expect(day1.next.streak).toBe(1);

    const day4 = updateRetention(day1.next, {
      activityId: "practice_MCQ_general",
      progressDelta: 10,
      todayString: "2026-12-23",
    });
    expect(day4.streakReset).toBe(true);
    expect(day4.next.streak).toBe(1);
    expect(day4.next.todayProgress).toBe(10);

    const day4Dup = updateRetention(day4.next, {
      activityId: "practice_MCQ_general",
      progressDelta: 10,
      todayString: "2026-12-23",
    });
    expect(day4Dup.alreadyCompleted).toBe(true);
    expect(day4Dup.next.streak).toBe(1);
    expect(day4Dup.next.todayProgress).toBe(10);
  });
});
