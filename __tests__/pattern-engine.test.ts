import * as fs from "fs";
import * as path from "path";
import {
  PATTERN_ENGINE_VERSION,
  analyzeNorcetDataset,
  buildPatternGenerationBrief,
  type SourceQuestionInput,
} from "../backend/norcet/patternEngine";

const QUESTIONS_PATH = path.resolve("data/practice/questions.json");
const PROFILE_PATH = path.resolve("NURSEAI_PATTERN_DATASET_PROFILE.json");

describe("Milestone 1 — NORCET Pattern Intelligence Engine", () => {
  const realQuestions = JSON.parse(fs.readFileSync(QUESTIONS_PATH, "utf8")) as SourceQuestionInput[];

  it("analyses all 227 real source questions with zero invalid records and zero mutation", () => {
    const beforeSnapshot = JSON.stringify(realQuestions);
    const fixedTime = "2026-12-31T00:00:00.000Z";
    const profile = analyzeNorcetDataset(realQuestions, { analyzedAt: fixedTime });

    expect(profile.schemaVersion).toBe("1.0.0");
    expect(profile.engineVersion).toBe(PATTERN_ENGINE_VERSION);
    expect(profile.totals.inputRecords).toBe(227);
    expect(profile.totals.validRecords).toBe(227);
    expect(profile.totals.invalidRecords).toBe(0);
    expect(profile.totals.uniqueSubjects).toBe(11);
    expect(profile.totals.uniqueNormalizedStems).toBe(226);
    expect(profile.totals.exactDuplicateStems).toBe(1);
    expect(JSON.stringify(realQuestions)).toBe(beforeSnapshot);
  });

  it("produces deterministic repeated analysis and matches saved dataset hash", () => {
    const fixedTime = "2026-12-31T00:00:00.000Z";
    const p1 = analyzeNorcetDataset(realQuestions, { analyzedAt: fixedTime });
    const p2 = analyzeNorcetDataset(realQuestions, { analyzedAt: fixedTime });
    expect(p1).toEqual(p2);

    const saved = JSON.parse(fs.readFileSync(PROFILE_PATH, "utf8"));
    expect(saved.datasetHashSha256).toBe(p1.datasetHashSha256);
    expect(saved.totals).toEqual(p1.totals);
  });

  it("handles invalid records and missing metadata safely", () => {
    const mixed: SourceQuestionInput[] = [
      { id: "bad_1" }, // missing questionText/options/correctOptionIndex
      null as unknown as SourceQuestionInput,
      {
        id: "ok_missing_meta",
        questionText: "Which nursing action is priority for acute airway obstruction?",
        options: ["Open airway", "Document findings", "Check billing", "Call dietary"],
        correctOptionIndex: 0,
        explanation: "Airway comes first under ABC.",
      },
    ];

    const profile = analyzeNorcetDataset(mixed, { analyzedAt: "2026-12-31T00:00:00.000Z" });
    expect(profile.totals.inputRecords).toBe(3);
    expect(profile.totals.invalidRecords).toBe(2);
    expect(profile.totals.validRecords).toBe(1);
    expect(profile.distributions.bySubject.UNKNOWN_SUBJECT).toBe(1);
    expect(profile.distributions.byFormat.PRIORITY_SETTING).toBe(1);
  });

  it("exposes explicit vs derived vs unknown provenance buckets cleanly", () => {
    const profile = analyzeNorcetDataset(realQuestions, { analyzedAt: "2026-12-31T00:00:00.000Z" });
    expect(profile.dataProvenance.explicitFields).toContain("subjectId");
    expect(profile.dataProvenance.derivedFields).toContain("format");
    expect(profile.dataProvenance.inferredFields).toEqual([]);
    expect(profile.dataProvenance.unknownFields).toContain("officialDifficultyLabel");
    expect(profile.dataProvenance.unknownFields).toContain("predictiveAccuracy");
  });

  it("builds a RAG-independent generation brief contract without clinical facts", () => {
    const profile = analyzeNorcetDataset(realQuestions, { analyzedAt: "2026-12-31T00:00:00.000Z" });
    const brief = buildPatternGenerationBrief(profile, {
      subjectId: "subj_fundamentals_of_nursing",
      topicId: "topic_infection_control",
      conceptId: "concept_hand_hygiene",
    });

    expect(brief.patternProfileVersion).toBe("1.0.0");
    expect(brief.datasetHashSha256).toBe(profile.datasetHashSha256);
    expect(brief.provenanceNote).toBe("STRUCTURAL_GUIDANCE_ONLY_NO_CLINICAL_FACTS");
    expect(brief.distractorConstructionGuidance.length).toBeGreaterThanOrEqual(2);
  });

  it("remains strictly independent of RAG and AskAI modules", () => {
    const src = fs.readFileSync(path.resolve("backend/norcet/patternEngine.ts"), "utf8");
    expect(src).not.toMatch(/from\s+["'][^"']*\/rag\//);
    expect(src).not.toMatch(/from\s+["'][^"']*\/askai\//);
  });
});
