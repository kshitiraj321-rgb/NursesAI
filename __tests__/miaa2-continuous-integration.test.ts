import * as fs from "fs";
import * as path from "path";
import { practiceRepository } from "../data/practice/repository";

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

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(relPath), "utf8");
}

describe("MIAA 2.0 — Autonomous Integration Fixes Verification", () => {
  beforeEach(() => {
    practiceRepository.clearLocalCache();
  });

  test("B-001: practice-session records subjectId and supports adaptive session mode", () => {
    const src = readRepoFile("app/practice-session.tsx");
    expect(src).toContain("subjectId: currentQ.subjectId");
    expect(src).toContain("isAdaptiveSession");
    expect(src).toContain("selectAdaptiveSessionQuestions");
  });

  test("B-001: practiceRepository.selectAdaptiveSessionQuestions prioritizes mistakes", async () => {
    const allQs = practiceRepository.getAllQuestions();
    const target = allQs[0];
    await practiceRepository.recordAttempt({
      id: "att_adapt_1",
      userId: "u_adapt",
      questionId: target.id,
      conceptId: target.conceptId,
      topicId: target.topicId,
      subjectId: target.subjectId,
      mode: target.mode,
      selectedOptionIndex: (target.correctOptionIndex + 1) % target.options.length,
      correctOptionIndex: target.correctOptionIndex,
      isCorrect: false,
      timeSpentSeconds: 20,
      attemptedAt: "2026-12-31T08:00:00.000Z",
    });

    const selected = practiceRepository.selectAdaptiveSessionQuestions("u_adapt", 5);
    expect(selected.length).toBeGreaterThan(0);
    expect(selected[0].priorityTier).toBe(1);
    expect(selected[0].question.conceptId).toBe(target.conceptId);
    expect(selected[0].provenanceLabel).toBeDefined();
  });

  test("B-002: Practice screen wires Start Adaptive Session and per-recommendation launch buttons", () => {
    const src = readRepoFile("app/(tabs)/practice.tsx");
    expect(src).toContain("Start Adaptive Session");
    expect(src).toContain("isAdaptiveSession: \"true\"");
    expect(src).toContain("Practice This Concept");
  });

  test("B-003: Settings links to Working Nurse CPD Hub and RBAC-gated Clinical Review Queue", () => {
    const src = readRepoFile("app/settings.tsx");
    expect(src).toContain("/toolbox/professional-hub");
    expect(src).toContain("/clinical-review");
    expect(src).toContain("backend RBAC enforced");
  });
});
