import { buildAdaptiveRecommendations } from "../data/intelligence/adaptiveEngine";
import type { StudentPerformanceSnapshot } from "../data/intelligence/performanceEngine";
import {
  addQuestionTime,
  buildAttemptsFromMockExam,
  createMockExamSession,
  selectMockAnswer,
  submitMockExam,
} from "../data/practice/mockExamEngine";
import type { MistakeRecord, PracticeQuestion } from "../data/types/practice";
import { calcBMI } from "../utils/calculators/bmi";

function makeSnapshot(userId: string): StudentPerformanceSnapshot {
  return {
    userId,
    generatedAt: "2026-01-01T00:00:00.000Z",
    sourceBoundary: "GEN2_IMMUTABLE_ATTEMPTS_ONLY",
    totalAttempts: 5,
    totalCorrect: 2,
    totalIncorrect: 3,
    globalAccuracyPercent: 40,
    globalConfidence: "MEDIUM",
    trend: "stable",
    responseTime: {
      validSamples: 5,
      ignoredSamples: 0,
      averageSeconds: 20,
      medianSeconds: 18,
      minSeconds: 10,
      maxSeconds: 30,
    },
    bySubject: {},
    byTopic: {},
    byMode: {},
    byConcept: {},
    repeatedMistakes: [],
    learningGaps: [],
    strongConcepts: [],
  };
}

function makeQuestion(id: string): PracticeQuestion {
  return {
    id,
    conceptId: `concept_${id}`,
    topicId: "topic_1",
    subjectId: "subj_msn",
    mode: "MCQ",
    questionText: `Question ${id}?`,
    options: ["A", "B", "C", "D"],
    correctOptionIndex: 0,
    explanation: "Because A.",
    meta: { verificationStatus: "HUMAN_VERIFIED" } as PracticeQuestion["meta"],
  };
}

describe("Domain Completeness Fixes", () => {
  describe("adaptiveEngine REVIEW_MISTAKES mode fallback", () => {
    it("recommends MCQ instead of empty CONCEPT_CHECK when conceptId is absent", () => {
      const mistakes: MistakeRecord[] = [
        {
          id: "m1",
          userId: "u1",
          conceptId: "",
          topicId: "topic_1",
          questionId: "q1",
          status: "ACTIVE",
          failureCount: 2,
          consecutiveCorrect: 0,
          firstFailedAt: "2026-01-01T00:00:00.000Z",
          lastFailedAt: "2026-01-01T00:00:00.000Z",
        },
      ];

      const recs = buildAdaptiveRecommendations({
        snapshot: makeSnapshot("u1"),
        mastery: [],
        mistakes,
      });

      const reviewRec = recs.find((r) => r.action === "REVIEW_MISTAKES");
      expect(reviewRec).toBeDefined();
      expect(reviewRec?.recommendedMode).toBe("MCQ");
    });

    it("keeps CONCEPT_CHECK when conceptId is present", () => {
      const mistakes: MistakeRecord[] = [
        {
          id: "m2",
          userId: "u1",
          conceptId: "concept_shock",
          topicId: "topic_1",
          questionId: "q2",
          status: "ACTIVE",
          failureCount: 1,
          consecutiveCorrect: 0,
          firstFailedAt: "2026-01-01T00:00:00.000Z",
          lastFailedAt: "2026-01-01T00:00:00.000Z",
        },
      ];

      const recs = buildAdaptiveRecommendations({
        snapshot: makeSnapshot("u1"),
        mastery: [],
        mistakes,
      });

      const reviewRec = recs.find((r) => r.action === "REVIEW_MISTAKES");
      expect(reviewRec?.recommendedMode).toBe("CONCEPT_CHECK");
    });
  });

  describe("mockExamEngine seeded selection & per-question timing", () => {
    const bank = Array.from({ length: 12 }, (_, i) => makeQuestion(`q${i + 1}`));

    it("produces deterministic order for the same seed and differs across seeds", () => {
      const s1a = createMockExamSession({
        userId: "u1",
        availableQuestions: bank,
        config: { durationMinutes: 20, questionCount: 6 },
        nowMs: 1_000_000,
        sessionId: "sess_a",
        seed: 42,
      });
      const s1b = createMockExamSession({
        userId: "u1",
        availableQuestions: bank,
        config: { durationMinutes: 20, questionCount: 6 },
        nowMs: 1_000_000,
        sessionId: "sess_b",
        seed: 42,
      });
      const s2 = createMockExamSession({
        userId: "u1",
        availableQuestions: bank,
        config: { durationMinutes: 20, questionCount: 6 },
        nowMs: 1_000_000,
        sessionId: "sess_c",
        seed: 99,
      });

      const ids1a = s1a.questions.map((q) => q.id);
      const ids1b = s1b.questions.map((q) => q.id);
      const ids2 = s2.questions.map((q) => q.id);

      expect(ids1a).toEqual(ids1b);
      expect(ids1a).not.toEqual(ids2);
    });

    it("uses per-question questionTimesSec in buildAttemptsFromMockExam with avg fallback", () => {
      let state = createMockExamSession({
        userId: "u1",
        availableQuestions: bank.slice(0, 2),
        config: { durationMinutes: 10, questionCount: 2 },
        nowMs: 10_000,
        sessionId: "mock_time_test",
        seed: 7,
      });

      const [firstQ, secondQ] = state.questions;
      state = selectMockAnswer(state, firstQ.id, 0);
      state = addQuestionTime(state, firstQ.id, 12.4);
      state = selectMockAnswer(state, secondQ.id, 1);
      // Do NOT record per-question time for secondQ -> should fall back to avgTime
      state = submitMockExam(state, "manual", 90_000); // 80s elapsed, 2 answered -> avg 40s

      const attempts = buildAttemptsFromMockExam(state, "2026-01-01T00:01:30.000Z");
      const firstAtt = attempts.find((a) => a.questionId === firstQ.id);
      const secondAtt = attempts.find((a) => a.questionId === secondQ.id);

      expect(firstAtt?.timeSpentSeconds).toBe(12);
      expect(secondAtt?.timeSpentSeconds).toBe(40);
    });
  });

  describe("bmi Asian-Indian cutoff informational note", () => {
    it("shows Asian-Indian cutoff note at 23.5 kg/m² while keeping WHO classification explicit", () => {
      const res = calcBMI(68, 170);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value).toBe(23.5);
        expect(res.warning).toBeDefined();
        expect(res.warning).toContain("WHO");
        expect(res.warning).toContain("Asian-Indian");
        expect(res.warning).toContain("23.0–24.9");
      }
    });
  });
});
