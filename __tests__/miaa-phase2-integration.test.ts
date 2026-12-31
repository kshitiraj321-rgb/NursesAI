import * as fs from "fs";
import * as path from "path";
import { practiceRepository } from "../data/practice/repository";
import { calcBMI, calcDrugDosage, calcFluidBalance } from "../utils/calculators";
import { WORKING_NURSE_MODULES } from "../data/professional/cpdCatalog";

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

describe("MIAA Phase 2 — Product Integration Verification", () => {
  beforeEach(() => {
    practiceRepository.clearLocalCache();
  });

  test("P2-M1/M2: Repository exposes owner-isolated M4 snapshots & M5 adaptive recommendations", async () => {
    // Empty state returns INSUFFICIENT_DATA & BUILD_FOUNDATION
    const emptySnap = practiceRepository.getPerformanceSnapshot("u_empty");
    expect(emptySnap.totalAttempts).toBe(0);
    expect(emptySnap.globalAccuracyPercent).toBeNull();
    expect(emptySnap.globalConfidence).toBe("INSUFFICIENT_DATA");
    expect(emptySnap.sourceBoundary).toBe("GEN2_IMMUTABLE_ATTEMPTS_ONLY");

    const emptyRecs = practiceRepository.getAdaptiveRecommendations("u_empty");
    expect(emptyRecs).toHaveLength(1);
    expect(emptyRecs[0].action).toBe("BUILD_FOUNDATION");

    // Record attempts for u1 and u2 (Firestore offline fallback exercises local state)
    await practiceRepository.recordAttempt({
      id: "att_u1_1",
      userId: "u1",
      questionId: "q1",
      conceptId: "concept_sepsis",
      topicId: "topic_critical",
      subjectId: "subj_medsurg",
      mode: "MCQ",
      selectedOptionIndex: 1,
      correctOptionIndex: 0,
      isCorrect: false,
      timeSpentSeconds: 30,
      attemptedAt: "2026-12-30T10:00:00.000Z",
    });
    await practiceRepository.recordAttempt({
      id: "att_u2_1",
      userId: "u2",
      questionId: "q2",
      conceptId: "concept_burns",
      topicId: "topic_trauma",
      subjectId: "subj_medsurg",
      mode: "MCQ",
      selectedOptionIndex: 0,
      correctOptionIndex: 0,
      isCorrect: true,
      timeSpentSeconds: 15,
      attemptedAt: "2026-12-30T10:05:00.000Z",
    });

    const u1Snap = practiceRepository.getPerformanceSnapshot("u1");
    expect(u1Snap.totalAttempts).toBe(1);
    expect(u1Snap.globalAccuracyPercent).toBe(0);
    expect(u1Snap.byConcept["concept_sepsis"]).toBeDefined();
    expect(u1Snap.byConcept["concept_burns"]).toBeUndefined();

    const u1Recs = practiceRepository.getAdaptiveRecommendations("u1");
    expect(u1Recs[0].action).toBe("REVIEW_MISTAKES");
    expect(u1Recs[0].conceptId).toBe("concept_sepsis");
    expect(u1Recs[0].reason.length).toBeGreaterThan(10);

    const u2Snap = practiceRepository.getPerformanceSnapshot("u2");
    expect(u2Snap.totalAttempts).toBe(1);
    expect(u2Snap.globalAccuracyPercent).toBe(100);
    expect(u2Snap.byConcept["concept_sepsis"]).toBeUndefined();
  });

  test("P2-M1: Progress screen integrates M4 Performance Intelligence & Gen 2 boundary notice", () => {
    const src = readRepoFile("app/(tabs)/progress.tsx");
    expect(src).toContain("getPerformanceSnapshot");
    expect(src).toContain("snapshot.globalConfidence");
    expect(src).toContain("snapshot.trend");
    expect(src).toContain("snapshot.responseTime");
    expect(src).toContain("snapshot.repeatedMistakes");
    expect(src).toContain("snapshot.learningGaps");
    expect(src).toContain("snapshot.sourceBoundary");
  });

  test("P2-M2: Practice screen integrates M5 adaptive recommendations & provenance notice", () => {
    const src = readRepoFile("app/(tabs)/practice.tsx");
    expect(src).toContain("getAdaptiveRecommendations");
    expect(src).toContain("Adaptive Study Plan");
    expect(src).toContain("rec.contributingFactors");
    expect(src).toContain("REVIEW_REQUIRED_AI");
  });

  test("P2-M3: All 9 calculators & Working Nurse hub registered in Toolbox navigation", () => {
    const toolbox = readRepoFile("app/(tabs)/toolbox.tsx");
    const layout = readRepoFile("app/toolbox/_layout.tsx");
    for (const route of [
      "iv-drip-rate",
      "ml-per-hour",
      "drops-per-min",
      "temperature",
      "weight",
      "unit-conversion",
      "bmi",
      "fluid-balance",
      "dosage",
      "professional-hub",
    ]) {
      expect(toolbox).toContain(`/toolbox/${route}`);
      expect(layout).toContain(`name="${route}"`);
    }
  });

  test("P2-M3: New calculator screens use pure deterministic engines, reset, and disclaimers", () => {
    const bmi = readRepoFile("app/toolbox/bmi.tsx");
    expect(bmi).toContain("calcBMI");
    expect(bmi).toContain("handleReset");
    expect(bmi).toContain("formulaDisplay");
    expect(bmi).toContain("accessibilityLabel");

    const fb = readRepoFile("app/toolbox/fluid-balance.tsx");
    expect(fb).toContain("calcFluidBalance");
    expect(fb).toContain("handleReset");
    expect(fb).toContain("formulaDisplay");

    const dosage = readRepoFile("app/toolbox/dosage.tsx");
    expect(dosage).toContain("calcDrugDosage");
    expect(dosage).toContain("handleReset");
    expect(dosage).toContain("DOSE_UNITS");
    expect(dosage).toContain("High-Alert Medication Safety Disclaimer");

    // Cross-check deterministic engine outputs
    expect(calcBMI(68, 170).ok).toBe(true);
    expect(calcFluidBalance(2400, 1800).ok).toBe(true);
    expect(calcDrugDosage(500, 250, 5, "mg").ok).toBe(true);
  });

  test("P2-M4: Working Nurse Professional Hub preserves REVIEW_REQUIRED & non-accredited notices", () => {
    const hub = readRepoFile("app/toolbox/professional-hub.tsx");
    expect(hub).toContain("listProfessionalModulesByCategory");
    expect(hub).toContain("REVIEW_REQUIRED");
    expect(hub).toContain("Published: No");
    expect(hub).toContain("do NOT");
    expect(WORKING_NURSE_MODULES.every((m) => m.verificationStatus === "REVIEW_REQUIRED" && !m.published)).toBe(true);
  });
});
