import fs from "fs";
import path from "path";
import conceptsData from "../data/knowledge/concepts.json";
import mnemonicsData from "../data/knowledge/mnemonics.json";
import subjectsData from "../data/knowledge/subjects.json";
import topicsData from "../data/knowledge/topics.json";
import questionsData from "../data/practice/questions.json";
import { practiceRepository } from "../data/practice/repository";
import { buildAdaptiveRecommendations } from "../data/intelligence/adaptiveEngine";
import type { StudentPerformanceSnapshot } from "../data/intelligence/performanceEngine";
import type { MistakeRecord, PracticeQuestion } from "../data/types/practice";

jest.mock("../firebase", () => ({
  db: {},
  auth: {},
}));

jest.mock("firebase/firestore", () => ({
  doc: jest.fn((_db, pathStr) => ({ path: pathStr })),
  collection: jest.fn((_db, pathStr) => ({ path: pathStr })),
  getDocs: jest.fn(async () => ({ forEach: () => {} })),
  runTransaction: jest.fn(async () => {
    throw new Error("Offline test fallback");
  }),
}));

type SeedQuestion = PracticeQuestion & {
  meta: PracticeQuestion["meta"] & {
    legalClearance?: string;
    provenance?: string;
  };
};

const modeSeedsPath = path.resolve(__dirname, "../data/practice/modeSeeds.json");

function loadModeSeeds(): SeedQuestion[] {
  const raw = fs.readFileSync(modeSeedsPath, "utf-8");
  return JSON.parse(raw) as SeedQuestion[];
}

describe("Learning Modes — CONCEPT_CHECK & MNEMONIC_RECALL Seeds", () => {
  const subjectIds = new Set(subjectsData.map((s) => s.id));
  const topicById = new Map(topicsData.map((t) => [t.id, t]));
  const conceptById = new Map(conceptsData.map((c) => [c.id, c]));
  const mnemonicIds = new Set(mnemonicsData.map((m) => m.id));
  const originalQuestionIds = new Set(questionsData.map((q) => q.id));

  it("keeps original questions.json untouched at 227 items", () => {
    expect(questionsData).toHaveLength(227);
  });

  it("provides at least 20 CONCEPT_CHECK and 20 MNEMONIC_RECALL seeded items", () => {
    const seeds = loadModeSeeds();
    const conceptChecks = seeds.filter((q) => q.mode === "CONCEPT_CHECK");
    const mnemonicRecalls = seeds.filter((q) => q.mode === "MNEMONIC_RECALL");

    expect(conceptChecks.length).toBeGreaterThanOrEqual(20);
    expect(mnemonicRecalls.length).toBeGreaterThanOrEqual(20);
  });

  it("links every seeded item to valid taxonomy entries with consistent hierarchy", () => {
    const seeds = loadModeSeeds();

    for (const item of seeds) {
      expect(subjectIds.has(item.subjectId)).toBe(true);

      const topic = topicById.get(item.topicId);
      expect(topic).toBeDefined();
      expect(topic?.subjectId).toBe(item.subjectId);

      const concept = conceptById.get(item.conceptId);
      expect(concept).toBeDefined();
      expect(concept?.topicId).toBe(item.topicId);
      expect(concept?.subjectId).toBe(item.subjectId);

      if (item.mode === "MNEMONIC_RECALL") {
        expect(typeof item.mnemonicId).toBe("string");
        expect(mnemonicIds.has(item.mnemonicId!)).toBe(true);
      }
    }
  });

  it("ensures every seeded item has 4 distinct options, valid correctOptionIndex, and explanation", () => {
    const seeds = loadModeSeeds();

    for (const item of seeds) {
      expect(Array.isArray(item.options)).toBe(true);
      expect(item.options).toHaveLength(4);

      const trimmed = item.options.map((opt) => opt.trim().toLowerCase());
      expect(new Set(trimmed).size).toBe(4);
      expect(trimmed.every((opt) => opt.length > 0)).toBe(true);

      expect(Number.isInteger(item.correctOptionIndex)).toBe(true);
      expect(item.correctOptionIndex).toBeGreaterThanOrEqual(0);
      expect(item.correctOptionIndex).toBeLessThan(4);

      expect(typeof item.questionText).toBe("string");
      expect(item.questionText.trim().length).toBeGreaterThan(10);
      expect(typeof item.explanation).toBe("string");
      expect(item.explanation.trim().length).toBeGreaterThan(10);
    }
  });

  it("enforces REVIEW_REQUIRED, PENDING legalClearance, and source provenance on every seeded item", () => {
    const seeds = loadModeSeeds();

    for (const item of seeds) {
      expect(item.meta.verificationStatus).toBe("REVIEW_REQUIRED");
      expect(item.meta.legalClearance).toBe("PENDING");
      expect(typeof item.meta.provenance).toBe("string");
      expect(item.meta.provenance!.length).toBeGreaterThan(10);

      if (item.mode === "CONCEPT_CHECK") {
        expect(item.meta.provenance).toContain(item.conceptId);
      }
      if (item.mode === "MNEMONIC_RECALL") {
        expect(item.meta.provenance).toContain(item.mnemonicId!);
      }
    }
  });

  it("has zero duplicate IDs and zero ID collisions with questions.json", () => {
    const seeds = loadModeSeeds();
    const seen = new Set<string>();

    for (const item of seeds) {
      expect(originalQuestionIds.has(item.id)).toBe(false);
      expect(seen.has(item.id)).toBe(false);
      seen.add(item.id);
    }
  });

  it("exposes seeded CONCEPT_CHECK and MNEMONIC_RECALL items through practiceRepository", () => {
    const seeds = loadModeSeeds();
    const allQuestions = practiceRepository.getAllQuestions();
    const conceptChecks = practiceRepository.getQuestionsForMode("CONCEPT_CHECK");
    const mnemonicRecalls = practiceRepository.getQuestionsForMode("MNEMONIC_RECALL");
    const mcqs = practiceRepository.getQuestionsForMode("MCQ");

    expect(allQuestions.length).toBe(questionsData.length + seeds.length);
    expect(conceptChecks.length).toBeGreaterThanOrEqual(20);
    expect(mnemonicRecalls.length).toBeGreaterThanOrEqual(20);
    expect(mcqs.length).toBeGreaterThan(0);

    const firstSeed = seeds[0];
    const forConcept = practiceRepository.getQuestionsForConcept(firstSeed.conceptId);
    expect(forConcept.some((q) => q.id === firstSeed.id)).toBe(true);

    const forTopic = practiceRepository.getQuestionsForTopic(firstSeed.topicId, firstSeed.mode);
    expect(forTopic.some((q) => q.id === firstSeed.id)).toBe(true);
  });

  it("ensures adaptiveEngine recommends populated practice modes safely", () => {
    const snapshot: StudentPerformanceSnapshot = {
      userId: "u_mode_test",
      generatedAt: "2026-12-31T00:00:00.000Z",
      sourceBoundary: "GEN2_IMMUTABLE_ATTEMPTS_ONLY",
      totalAttempts: 4,
      totalCorrect: 1,
      totalIncorrect: 3,
      globalAccuracyPercent: 25,
      globalConfidence: "MEDIUM",
      trend: "stable",
      responseTime: {
        validSamples: 4,
        ignoredSamples: 0,
        averageSeconds: 15,
        medianSeconds: 15,
        minSeconds: 10,
        maxSeconds: 20,
      },
      bySubject: {},
      byTopic: {},
      byMode: {},
      byConcept: {},
      repeatedMistakes: [],
      learningGaps: [],
      strongConcepts: [],
    };
    const mistakes: MistakeRecord[] = [
      {
        id: "mistake_u_mode_test_c1",
        userId: "u_mode_test",
        conceptId: conceptsData[0].id,
        topicId: conceptsData[0].topicId,
        questionId: "pq_test",
        failureCount: 2,
        consecutiveCorrect: 0,
        status: "ACTIVE",
        firstFailedAt: "2026-12-31T00:00:00.000Z",
        lastFailedAt: "2026-12-31T00:00:00.000Z",
      },
    ];

    const recs = buildAdaptiveRecommendations({ snapshot, mastery: [], mistakes });
    expect(recs.length).toBeGreaterThan(0);

    for (const rec of recs) {
      expect(practiceRepository.getQuestionsForMode(rec.recommendedMode).length).toBeGreaterThan(0);
    }
  });
});
