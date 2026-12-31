import {
  buildAdaptiveRecommendations,
  computeResponseTimeStats,
  computeStudentPerformanceSnapshot,
  selectAdaptiveQuestions,
  summarizeLegacyQuizSessions,
} from "../data/intelligence";
import { listProfessionalModulesByCategory, WORKING_NURSE_MODULES } from "../data/professional/cpdCatalog";
import type {
  ConceptMasteryRecord,
  MistakeRecord,
  PracticeAttempt,
  PracticeQuestion,
} from "../data/types/practice";
import { calcBMI, calcDrugDosage, calcFluidBalance } from "../utils/calculators";

function makeAttempt(overrides: Partial<PracticeAttempt> & { id: string }): PracticeAttempt {
  return {
    userId: "u1",
    questionId: "q1",
    conceptId: "c1",
    topicId: "t1",
    subjectId: "s1",
    mode: "MCQ",
    selectedOptionIndex: 0,
    correctOptionIndex: 0,
    isCorrect: true,
    timeSpentSeconds: 20,
    attemptedAt: "2026-12-30T10:00:00.000Z",
    ...overrides,
  };
}

function makeMastery(overrides: Partial<ConceptMasteryRecord> & { conceptId: string }): ConceptMasteryRecord {
  return {
    userId: "u1",
    topicId: "t1",
    subjectId: "s1",
    state: "IMPROVING",
    totalAttempts: 3,
    correctAttempts: 2,
    consecutiveCorrect: 1,
    easeFactor: 2.5,
    intervalDays: 1,
    ...overrides,
  };
}

function makeMistake(overrides: Partial<MistakeRecord> & { conceptId: string }): MistakeRecord {
  return {
    id: `mistake_u1_${overrides.conceptId}`,
    userId: "u1",
    topicId: "t1",
    questionId: "q1",
    failureCount: 2,
    consecutiveCorrect: 0,
    status: "ACTIVE",
    firstFailedAt: "2026-12-28T10:00:00.000Z",
    lastFailedAt: "2026-12-30T10:00:00.000Z",
    ...overrides,
  };
}

function makeQuestion(id: string, conceptId: string, source = "NurseAI"): PracticeQuestion {
  return {
    id,
    conceptId,
    topicId: "t1",
    subjectId: "s1",
    mode: "MCQ",
    questionText: `Question ${id}`,
    options: ["A", "B", "C", "D"],
    correctOptionIndex: 0,
    explanation: "Rationale",
    meta: {
      verificationStatus: "REVIEW_REQUIRED",
      source,
      lastUpdated: "2026-12-31",
    } as any,
  };
}

describe("M4 — Student Performance Intelligence Engine", () => {
  test("Handles empty dataset without fabricating accuracy or mastery", () => {
    const snap = computeStudentPerformanceSnapshot({ userId: "u1", attempts: [] });
    expect(snap.totalAttempts).toBe(0);
    expect(snap.globalAccuracyPercent).toBeNull();
    expect(snap.globalConfidence).toBe("INSUFFICIENT_DATA");
    expect(snap.trend).toBe("insufficient_data");
    expect(snap.sourceBoundary).toBe("GEN2_IMMUTABLE_ATTEMPTS_ONLY");
  });

  test("Enforces owner isolation and separates Gen 1 session summaries", () => {
    const snap = computeStudentPerformanceSnapshot({
      userId: "u1",
      attempts: [
        makeAttempt({ id: "a1", userId: "u1", isCorrect: true }),
        makeAttempt({ id: "a2", userId: "u2", isCorrect: false }),
      ],
    });
    expect(snap.totalAttempts).toBe(1);
    expect(snap.globalAccuracyPercent).toBe(100);
    expect(snap.globalConfidence).toBe("INSUFFICIENT_DATA");

    const legacy = summarizeLegacyQuizSessions([
      { correctAnswers: 8, totalQuestions: 10 },
      { score: 5, total: 10 },
      { score: 0, total: 0 }, // ignored
    ]);
    expect(legacy.sourceBoundary).toBe("GEN1_SESSION_AGGREGATES_ONLY");
    expect(legacy.sessionCount).toBe(2);
    expect(legacy.sessionAccuracyPercent).toBe(65);
  });

  test("Computes response-time stats ignoring negative, NaN, and undefined values", () => {
    const stats = computeResponseTimeStats([10, 20, 30, -5, Number.NaN, undefined, 40]);
    expect(stats.validSamples).toBe(4);
    expect(stats.ignoredSamples).toBe(3);
    expect(stats.averageSeconds).toBe(25);
    expect(stats.medianSeconds).toBe(25);
  });

  test("Detects improving trend, repeated mistakes, and ranked learning gaps", () => {
    const attempts = [
      makeAttempt({ id: "a1", conceptId: "c_weak", isCorrect: false, attemptedAt: "2026-12-20T10:00:00.000Z" }),
      makeAttempt({ id: "a2", conceptId: "c_weak", isCorrect: false, attemptedAt: "2026-12-21T10:00:00.000Z" }),
      makeAttempt({ id: "a3", conceptId: "c_good", isCorrect: true, attemptedAt: "2026-12-22T10:00:00.000Z" }),
      makeAttempt({ id: "a4", conceptId: "c_good", isCorrect: true, attemptedAt: "2026-12-23T10:00:00.000Z" }),
    ];
    const snap = computeStudentPerformanceSnapshot({
      userId: "u1",
      attempts,
      mistakes: [makeMistake({ conceptId: "c_weak", failureCount: 2 })],
      mastery: [makeMastery({ conceptId: "c_weak", state: "WEAK", totalAttempts: 2, correctAttempts: 0 })],
    });
    expect(snap.trend).toBe("improving");
    expect(snap.repeatedMistakes).toHaveLength(1);
    expect(snap.repeatedMistakes[0].conceptId).toBe("c_weak");
    expect(snap.learningGaps[0].conceptId).toBe("c_weak");
    expect(snap.learningGaps[0].factors.length).toBeGreaterThan(0);
  });
});

describe("M5 — Adaptive Learning Engine", () => {
  test("Recommends BUILD_FOUNDATION when attempt history is insufficient", () => {
    const snap = computeStudentPerformanceSnapshot({ userId: "u1", attempts: [] });
    const recs = buildAdaptiveRecommendations({ snapshot: snap, mastery: [], mistakes: [] });
    expect(recs).toHaveLength(1);
    expect(recs[0].action).toBe("BUILD_FOUNDATION");
    expect(recs[0].reason.toLowerCase()).toContain("not enough");
  });

  test("Orders adaptive questions: mistakes -> spaced review -> learning gap -> general, with provenance labels", () => {
    const now = new Date("2026-12-31T10:00:00.000Z");
    const mistakes = [makeMistake({ conceptId: "c_err", failureCount: 3 })];
    const mastery = [
      makeMastery({
        conceptId: "c_due",
        state: "MASTERED",
        nextReviewAt: "2026-12-30T10:00:00.000Z",
      }),
    ];
    const snap = computeStudentPerformanceSnapshot({
      userId: "u1",
      attempts: [
        makeAttempt({ id: "a1", conceptId: "c_gap", isCorrect: false }),
        makeAttempt({ id: "a2", conceptId: "c_gap", isCorrect: false }),
        makeAttempt({ id: "a3", conceptId: "c_gap", isCorrect: true }),
      ],
      mistakes,
      mastery,
      now,
    });
    const qs = [
      makeQuestion("q4", "c_other", "NORCET Official PYQ"),
      makeQuestion("q3", "c_gap"),
      makeQuestion("q2", "c_due"),
      makeQuestion("q1", "c_err"),
    ];
    const selected = selectAdaptiveQuestions({ questions: qs, snapshot: snap, mastery, mistakes, limit: 4, now });
    expect(selected.map((s) => s.question.id)).toEqual(["q1", "q2", "q3", "q4"]);
    expect(selected[0].provenanceLabel).toBe("REVIEW_REQUIRED_AI");
    expect(selected[3].provenanceLabel).toBe("OFFICIAL_PYQ");
  });
});

describe("M8 — Deterministic Nursing Calculators (BMI, Fluid Balance, Dosage)", () => {
  test("calcBMI computes deterministically and validates boundaries", () => {
    const ok = calcBMI(70, 175);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value).toBe(22.9);
      expect(ok.unit).toBe("kg/m²");
    }
    expect(calcBMI(0, 175).ok).toBe(false);
    expect(calcBMI(70, 20).ok).toBe(false);
    expect(calcBMI(Number.NaN, 175).ok).toBe(false);
  });

  test("calcFluidBalance handles positive, negative, zero, and out-of-range inputs", () => {
    const pos = calcFluidBalance(2800, 1500);
    expect(pos.ok).toBe(true);
    if (pos.ok) {
      expect(pos.value).toBe(1300);
      expect(pos.warning).toBeDefined();
    }
    const neg = calcFluidBalance(1000, 2200);
    expect(neg.ok && neg.value).toBe(-1200);
    expect(calcFluidBalance(-10, 500).ok).toBe(false);
  });

  test("calcDrugDosage computes mL to administer deterministically", () => {
    const res = calcDrugDosage(500, 250, 5, "mg");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value).toBe(10);
      expect(res.unit).toBe("mL");
      expect(res.formulaDisplay).toContain("500 mg ÷ 250 mg");
    }
    expect(calcDrugDosage(0, 250, 5).ok).toBe(false);
    expect(calcDrugDosage(500, 0, 5).ok).toBe(false);
  });
});

describe("M9 — Working Nurse Professional Catalog Governance", () => {
  test("All professional modules remain REVIEW_REQUIRED and unpublished with source references", () => {
    expect(WORKING_NURSE_MODULES.length).toBeGreaterThanOrEqual(5);
    for (const mod of WORKING_NURSE_MODULES) {
      expect(mod.verificationStatus).toBe("REVIEW_REQUIRED");
      expect(mod.published).toBe(false);
      expect(mod.sourceReference.length).toBeGreaterThan(5);
      expect(mod.disclaimer.length).toBeGreaterThan(10);
    }
    const docs = listProfessionalModulesByCategory("DOCUMENTATION");
    expect(docs.length).toBe(2);
  });
});
