import { validateApprovedCorpus } from "../backend/askai/corpusValidator";
import type { RetrievalResult } from "../backend/askai/contracts";
import { practiceRepository } from "../data/practice/repository";

jest.mock("../firebase", () => ({
  db: {},
  auth: { currentUser: null },
}));

jest.mock("firebase/firestore", () => ({
  doc: jest.fn(() => ({})),
  collection: jest.fn(() => ({})),
  getDocs: jest.fn(),
  runTransaction: jest.fn(async () => {
    throw new Error("Simulated offline test");
  }),
}));

const NOW = new Date("2026-12-30T12:00:00.000Z");

function makeChunk(overrides: Partial<RetrievalResult> = {}): RetrievalResult {
  return {
    chunkId: "CHK-VALID",
    sourceId: "SRC-1",
    text: "Approved evidence text.",
    provenance: {
      sourceId: "SRC-1",
      title: "Standard Nursing Textbook",
      sourceType: "Textbook",
      legalClearance: "CLEARED",
      verificationStatus: "PUBLISHED",
      versionLifecycle: "CURRENT",
      expiresAt: "2027-12-30T00:00:00.000Z",
    },
    ...overrides,
  };
}

describe("Phase 7: corpusValidator", () => {
  test("approves only CLEARED, PUBLISHED, CURRENT, non-expired unique chunks", () => {
    const valid = makeChunk({ chunkId: "CHK-1" });
    const dup = makeChunk({ chunkId: "CHK-1" });
    const emptyText = makeChunk({ chunkId: "CHK-2", text: "   " });
    const reviewReq = makeChunk({
      chunkId: "CHK-3",
      provenance: { ...valid.provenance, verificationStatus: "REVIEW_REQUIRED" },
    });
    const aiGen = makeChunk({
      chunkId: "CHK-4",
      provenance: { ...valid.provenance, verificationStatus: "AI_GENERATED" },
    });
    const expired = makeChunk({
      chunkId: "CHK-5",
      provenance: { ...valid.provenance, expiresAt: "2026-01-01T00:00:00.000Z" },
    });
    const superseded = makeChunk({
      chunkId: "CHK-6",
      provenance: { ...valid.provenance, versionLifecycle: "SUPERSEDED" },
    });

    const report = validateApprovedCorpus(
      [valid, dup, emptyText, reviewReq, aiGen, expired, superseded],
      NOW
    );

    expect(report.approved).toHaveLength(1);
    expect(report.approved[0].chunkId).toBe("CHK-1");
    expect(report.rejected).toHaveLength(6);
  });
});

describe("Phase 8: practiceRepository.getRankedWeakConcepts", () => {
  afterEach(() => {
    practiceRepository.clearLocalCache();
  });

  test("returns empty array when no weak concepts or active mistakes exist", () => {
    expect(practiceRepository.getRankedWeakConcepts("new_user")).toEqual([]);
  });

  test("ranks failed concepts deterministically with human-readable reasons", async () => {
    const uid = "u_adaptive";
    await practiceRepository.recordAttempt({
      id: "att_1",
      userId: uid,
      questionId: "q_1",
      conceptId: "concept_alpha",
      topicId: "topic_1",
      mode: "MCQ",
      selectedOptionIndex: 0,
      correctOptionIndex: 1,
      isCorrect: false,
      timeSpentSeconds: 15,
      attemptedAt: "2026-12-30T11:00:00.000Z",
    });

    await practiceRepository.recordAttempt({
      id: "att_2",
      userId: uid,
      questionId: "q_2",
      conceptId: "concept_beta",
      topicId: "topic_2",
      mode: "MCQ",
      selectedOptionIndex: 0,
      correctOptionIndex: 1,
      isCorrect: false,
      timeSpentSeconds: 12,
      attemptedAt: "2026-12-30T11:01:00.000Z",
    });

    await practiceRepository.recordAttempt({
      id: "att_3",
      userId: uid,
      questionId: "q_2",
      conceptId: "concept_beta",
      topicId: "topic_2",
      mode: "MCQ",
      selectedOptionIndex: 0,
      correctOptionIndex: 1,
      isCorrect: false,
      timeSpentSeconds: 11,
      attemptedAt: "2026-12-30T11:02:00.000Z",
    });

    const ranked = practiceRepository.getRankedWeakConcepts(uid);
    expect(ranked).toHaveLength(2);
    expect(ranked[0].conceptId).toBe("concept_beta");
    expect(ranked[0].failureCount).toBe(2);
    expect(ranked[0].reason).toContain("2 unresolved failures");
    expect(ranked[1].conceptId).toBe("concept_alpha");
    expect(ranked[1].failureCount).toBe(1);
  });
});
