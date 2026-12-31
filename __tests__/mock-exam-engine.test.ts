import {
  buildAttemptsFromMockExam,
  clearMockAnswer,
  createMockExamSession,
  formatCountdown,
  getQuestionStatus,
  getRemainingSeconds,
  getTimeWarningLevel,
  navigateMockTo,
  restoreMockExamState,
  selectMockAnswer,
  serializeMockExamState,
  submitMockExam,
  summarizeMockExam,
  toggleMockMarkForReview,
} from "../data/practice/mockExamEngine";
import type { PracticeQuestion } from "../data/types/practice";
import { createClinicalReviewService } from "../backend/review/reviewService";
import { createInMemoryReviewStore } from "../backend/review/reviewStore";
import type { ClinicalReviewItem, ReviewerIdentity } from "../backend/review/contracts";

function makeQ(id: string, subjectId: string, source = "NurseAI"): PracticeQuestion {
  return {
    id,
    conceptId: `c_${id}`,
    topicId: `t_${id}`,
    subjectId,
    mode: "MCQ",
    questionText: `Question ${id}`,
    options: ["A", "B", "C", "D"],
    correctOptionIndex: 1,
    explanation: "Rationale",
    meta: {
      verificationStatus: "REVIEW_REQUIRED",
      source,
      lastUpdated: "2026-12-31",
    } as any,
  };
}

describe("B-004 — Timed NORCET Mock Exam Simulator Engine", () => {
  const qs = [
    makeQ("q1", "subj_medsurg", "NORCET Official PYQ"),
    makeQ("q2", "subj_medsurg"),
    makeQ("q3", "subj_pharma"),
  ];

  test("Initializes configurable session with drift-free countdown and warning levels", () => {
    const start = 1_700_000_000_000;
    const s = createMockExamSession({
      userId: "u1",
      availableQuestions: qs,
      config: { durationMinutes: 10, questionCount: 10 }, // clamps to 3 available
      nowMs: start,
      sessionId: "mock_1",
    });
    expect(s.questions).toHaveLength(3);
    expect(getRemainingSeconds(s, start)).toBe(600);
    expect(formatCountdown(600)).toBe("10:00");
    expect(getTimeWarningLevel(600)).toBe("normal");
    expect(getTimeWarningLevel(250)).toBe("warning_5m");
    expect(getTimeWarningLevel(45)).toBe("critical_1m");
    expect(getTimeWarningLevel(0)).toBe("expired");
  });

  test("Tracks answer, clear, mark-for-review, and palette status transitions", () => {
    let s = createMockExamSession({
      userId: "u1",
      availableQuestions: qs,
      config: { durationMinutes: 10, questionCount: 3 },
      nowMs: 1000,
      sessionId: "mock_2",
    });
    expect(getQuestionStatus(s, "q1")).toBe("unanswered");

    s = selectMockAnswer(s, "q1", 1);
    expect(getQuestionStatus(s, "q1")).toBe("answered");

    s = toggleMockMarkForReview(s, "q1");
    expect(getQuestionStatus(s, "q1")).toBe("answered_marked");

    s = clearMockAnswer(s, "q1");
    expect(getQuestionStatus(s, "q1")).toBe("marked");

    s = toggleMockMarkForReview(s, "q1");
    expect(getQuestionStatus(s, "q1")).toBe("unanswered");

    s = navigateMockTo(s, 99);
    expect(s.currentIndex).toBe(2);
    s = navigateMockTo(s, -5);
    expect(s.currentIndex).toBe(0);
  });

  test("Supports manual/timeout submission, prevents duplicate submits, and computes summaries", () => {
    const start = 1_000_000;
    let s = createMockExamSession({
      userId: "u1",
      availableQuestions: qs,
      config: { durationMinutes: 5, questionCount: 3 },
      nowMs: start,
      sessionId: "mock_3",
    });
    s = selectMockAnswer(s, "q1", 1); // correct
    s = selectMockAnswer(s, "q2", 0); // incorrect
    // q3 unanswered

    const submitted = submitMockExam(s, "timeout", start + 300_000);
    expect(submitted.submitted).toBe(true);
    expect(submitted.submissionReason).toBe("timeout");

    // Duplicate submit or mutation after submit is ignored
    const duplicate = submitMockExam(submitted, "manual", start + 310_000);
    expect(duplicate.submissionReason).toBe("timeout");
    expect(duplicate.submittedAtMs).toBe(start + 300_000);
    expect(selectMockAnswer(submitted, "q3", 1).answers["q3"]).toBeUndefined();

    const summary = summarizeMockExam(submitted);
    expect(summary.totalQuestions).toBe(3);
    expect(summary.answeredCount).toBe(2);
    expect(summary.unansweredCount).toBe(1);
    expect(summary.correctCount).toBe(1);
    expect(summary.incorrectCount).toBe(1);
    expect(summary.accuracyPercent).toBe(50);
    expect(summary.bySubject).toHaveLength(2);
    expect(summary.provenanceCounts.OFFICIAL_PYQ).toBe(1);
    expect(summary.provenanceCounts.REVIEW_REQUIRED_AI).toBe(2);

    const attempts = buildAttemptsFromMockExam(submitted, "2026-12-31T10:00:00.000Z");
    expect(attempts).toHaveLength(2);
    expect(attempts[0].subjectId).toBe("subj_medsurg");
  });

  test("Handles interrupted-session serialization and corrupted payloads safely", () => {
    const s = selectMockAnswer(
      createMockExamSession({
        userId: "u1",
        availableQuestions: qs,
        config: { durationMinutes: 15, questionCount: 3 },
        nowMs: 5000,
        sessionId: "mock_4",
      }),
      "q2",
      2
    );
    const restored = restoreMockExamState(serializeMockExamState(s));
    expect(restored?.sessionId).toBe("mock_4");
    expect(restored?.answers["q2"]).toBe(2);
    expect(restoreMockExamState("{bad-json")).toBeNull();
    expect(restoreMockExamState(null)).toBeNull();
  });
});

describe("B-006 — Question-Level Legal Clearance Governance", () => {
  test("Blocks clinical approval of a NORCET_QUESTION with PENDING/RESTRICTED legalClearance", async () => {
    const reviewer: ReviewerIdentity = { uid: "u-clin", roles: ["CLINICAL_REVIEWER"] };
    const store = createInMemoryReviewStore();
    const item: ClinicalReviewItem = {
      itemId: "rev_q_legal_1",
      itemType: "NORCET_QUESTION",
      refId: "q_legal_1",
      title: "Sample restricted question",
      status: "REVIEW_REQUIRED",
      published: false,
      version: 1,
      contentHash: "h1",
      citations: [
        {
          sourceId: "pubmed",
          title: "Ref title",
          sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/123/",
        },
      ],
      question: {
        stem: "Stem?",
        options: ["A", "B", "C", "D"],
        correctOptionIndex: 0,
        origin: "AI_GENERATED",
        legalClearance: "RESTRICTED",
      },
      hasConflict: false,
      notes: [],
      createdAt: "2026-12-31T10:00:00.000Z",
      updatedAt: "2026-12-31T10:00:00.000Z",
    };
    await store.seedItem(item);
    const service = createClinicalReviewService(store);
    const claimed = await service.claimReview(reviewer, { itemId: "rev_q_legal_1", expectedVersion: 1 });
    await expect(
      service.approveItem(reviewer, { itemId: "rev_q_legal_1", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "LEGAL_CLEARANCE_REQUIRED", statusCode: 400 });
  });
});
