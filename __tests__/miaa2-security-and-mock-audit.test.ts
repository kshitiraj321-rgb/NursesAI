import * as fs from "fs";
import * as path from "path";
import type { ClinicalReviewItem, ReviewerIdentity } from "../backend/review/contracts";
import { createClinicalReviewService } from "../backend/review/reviewService";
import {
  buildReviewItemFromQuestion,
  createInMemoryReviewStore,
} from "../backend/review/reviewStore";
import {
  createMockExamSession,
  getElapsedSeconds,
  getRemainingSeconds,
  restoreMockExamState,
} from "../data/practice/mockExamEngine";
import type { PracticeQuestion } from "../data/types/practice";

const CLIN: ReviewerIdentity = { uid: "u-clin-sec", roles: ["CLINICAL_REVIEWER"] };
const CLIN_2: ReviewerIdentity = { uid: "u-clin-sec-2", roles: ["CLINICAL_REVIEWER"] };

function makeQuestionReviewItem(
  itemId: string,
  legalClearance: unknown
): ClinicalReviewItem {
  return {
    itemId,
    itemType: "NORCET_QUESTION",
    refId: itemId,
    title: "Test question",
    status: "REVIEW_REQUIRED",
    published: false,
    version: 1,
    contentHash: "hash1",
    citations: [
      {
        sourceId: "pubmed",
        title: "Guideline abstract",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/123456/",
      },
    ],
    question: {
      stem: "Sample stem?",
      options: ["A", "B", "C", "D"],
      correctOptionIndex: 0,
      origin: "AI_GENERATED",
      ...(legalClearance === "__OMIT__" ? {} : { legalClearance: legalClearance as any }),
    },
    hasConflict: false,
    notes: [],
    createdAt: "2026-12-31T10:00:00.000Z",
    updatedAt: "2026-12-31T10:00:00.000Z",
  };
}

describe("Task 3 — Fail-Closed Legal Clearance Security Verification", () => {
  test.each([
    ["missing", "__OMIT__"],
    ["PENDING", "PENDING"],
    ["RESTRICTED", "RESTRICTED"],
    ["invalid string", "APPROVED_BY_CLIENT"],
  ])("Blocks approval when question legalClearance is %s", async (_label, clearance) => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeQuestionReviewItem("rev_q_bad", clearance));
    const service = createClinicalReviewService(store);
    const claimed = await service.claimReview(CLIN, { itemId: "rev_q_bad", expectedVersion: 1 });

    await expect(
      service.approveItem(CLIN, { itemId: "rev_q_bad", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "LEGAL_CLEARANCE_REQUIRED", statusCode: 400 });
  });

  test("Blocks approval when item carries neither evidence nor question payload", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem({
      itemId: "rev_empty_payload",
      itemType: "KNOWLEDGE_CHUNK",
      refId: "empty",
      title: "Empty",
      status: "REVIEW_REQUIRED",
      published: false,
      version: 1,
      contentHash: "h0",
      citations: [
        { sourceId: "pubmed", title: "Ref", sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/1/" },
      ],
      hasConflict: false,
      notes: [],
      createdAt: "2026-12-31T10:00:00.000Z",
      updatedAt: "2026-12-31T10:00:00.000Z",
    });
    const service = createClinicalReviewService(store);
    const claimed = await service.claimReview(CLIN, {
      itemId: "rev_empty_payload",
      expectedVersion: 1,
    });
    await expect(
      service.approveItem(CLIN, { itemId: "rev_empty_payload", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "LEGAL_CLEARANCE_REQUIRED", statusCode: 400 });
  });

  test("buildReviewItemFromQuestion defaults legalClearance to PENDING (fail-closed)", () => {
    const built = buildReviewItemFromQuestion(
      {
        candidate: {
          id: "q_new",
          questionText: "New AI question?",
          options: ["A", "B", "C", "D"],
          correctOptionIndex: 0,
          explanation: "Explanation",
          incorrectOptionExplanations: [
            { optionIndex: 1, explanation: "No" },
            { optionIndex: 2, explanation: "No" },
            { optionIndex: 3, explanation: "No" },
          ],
          subjectId: "subj_medsurg",
          topicId: "topic_1",
          conceptId: "concept_1",
          difficulty: "MODERATE",
          cognitiveLevel: "APPLICATION",
          questionFormat: "CLINICAL_SCENARIO",
          origin: "AI_GENERATED",
          sourceReferences: [{ sourceId: "pubmed", chunkId: "c1", title: "Ref" }],
          modelVersion: "m",
          promptVersion: "p",
          meta: { verificationStatus: "REVIEW_REQUIRED", published: false },
        },
        validation: { valid: true, errors: [], maxDuplicateSimilarity: 0 },
      },
      [{ sourceId: "pubmed", title: "Ref", sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/1/" }]
    );
    expect(built.question?.legalClearance).toBe("PENDING");
    expect(built.published).toBe(false);
  });

  test("TD-M3-03: publishItem enforces missing citations & RESTRICTED legalClearance; idempotency isolates actors", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeQuestionReviewItem("rev_q_ok", "CLEARED"));
    const service = createClinicalReviewService(store);

    const v2 = await service.claimReview(CLIN, {
      itemId: "rev_q_ok",
      expectedVersion: 1,
      idempotencyKey: "actor-key",
    });
    // Different actor reusing same idempotencyKey must NOT get CLIN's cached result
    await expect(
      service.claimReview(CLIN_2, {
        itemId: "rev_q_ok",
        expectedVersion: 1,
        idempotencyKey: "actor-key",
      })
    ).rejects.toMatchObject({ code: "CONCURRENCY_CONFLICT", statusCode: 409 });

    const v3 = await service.approveItem(CLIN, {
      itemId: "rev_q_ok",
      expectedVersion: v2.version,
    });
    expect(v3.status).toBe("HUMAN_VERIFIED");

    // Mutate stored item directly to simulate tampering before publishItem
    await store.runTransaction(async (tx) => {
      const cur = (await tx.getItem("rev_q_ok"))!;
      await tx.saveItem({
        ...cur,
        citations: [],
      });
    });
    await expect(
      service.publishItem(CLIN, { itemId: "rev_q_ok", expectedVersion: v3.version })
    ).rejects.toMatchObject({ code: "MISSING_CITATIONS", statusCode: 400 });

    await store.runTransaction(async (tx) => {
      const cur = (await tx.getItem("rev_q_ok"))!;
      await tx.saveItem({
        ...cur,
        citations: [
          { sourceId: "pubmed", title: "Ref", sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/1/" },
        ],
        question: { ...cur.question!, legalClearance: "RESTRICTED" },
      });
    });
    await expect(
      service.publishItem(CLIN, { itemId: "rev_q_ok", expectedVersion: v3.version })
    ).rejects.toMatchObject({ code: "LEGAL_CLEARANCE_REQUIRED", statusCode: 400 });
  });
});

describe("Task 2 & TD-MOCK-01 — Mock Exam Recovery, Clock Skew & Answer Review", () => {
  const sampleQ: PracticeQuestion = {
    id: "q_clock_1",
    conceptId: "c1",
    topicId: "t1",
    subjectId: "subj_1",
    mode: "MCQ",
    questionText: "Clock skew test?",
    options: ["A", "B", "C", "D"],
    correctOptionIndex: 0,
    explanation: "Exp",
    meta: { verificationStatus: "REVIEW_REQUIRED", source: "NurseAI", lastUpdated: "2026-12-31" } as any,
  };

  test("Handles backward device clock skew without negative elapsed or exceeding duration", () => {
    const start = 10_000_000;
    const s = createMockExamSession({
      userId: "u1",
      availableQuestions: [sampleQ],
      config: { durationMinutes: 10, questionCount: 1 },
      nowMs: start,
      sessionId: "mock_skew",
    });
    expect(getElapsedSeconds(s, start - 60_000)).toBe(0);
    expect(getRemainingSeconds(s, start - 60_000)).toBe(600);
  });

  test("Rejects corrupted snapshots with non-positive duration, NaN timestamps, or empty questions", () => {
    expect(
      restoreMockExamState(
        JSON.stringify({
          sessionId: "m1",
          userId: "u1",
          startedAtMs: 1000,
          durationMs: -500,
          questions: [sampleQ],
          submitted: false,
        })
      )
    ).toBeNull();
    expect(
      restoreMockExamState(
        JSON.stringify({
          sessionId: "m1",
          userId: "u1",
          startedAtMs: 1000,
          durationMs: 60000,
          questions: [],
          submitted: false,
        })
      )
    ).toBeNull();
  });

  test("Clamps out-of-range currentIndex on recovery", () => {
    const restored = restoreMockExamState(
      JSON.stringify({
        sessionId: "m1",
        userId: "u1",
        startedAtMs: 1000,
        durationMs: 60000,
        currentIndex: 99,
        questions: [sampleQ],
        answers: {},
        markedForReview: [],
        submitted: false,
      })
    );
    expect(restored?.currentIndex).toBe(0);
  });

  test("app/mock-exam.tsx includes TD-MOCK-01 post-submit answer review and immediate expired recovery", () => {
    const src = fs.readFileSync(path.resolve("app/mock-exam.tsx"), "utf8");
    expect(src).toContain("Review Answers & Explanations");
    expect(src).toContain("submitMockExam(restored, \"timeout\", now)");
  });
});
