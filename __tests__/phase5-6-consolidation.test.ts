import * as fs from "fs";
import * as path from "path";
import { updateRetention } from "../data/practice/retention";
import { practiceRepository } from "../data/practice/repository";
import { knowledgeRepository } from "../data/knowledge/repository";

jest.mock("../firebase", () => ({
  db: {},
  auth: { currentUser: null },
}));

describe("Phase 5.6/5.7: Consolidation Invariants", () => {
  afterEach(() => {
    practiceRepository.clearLocalCache();
  });

  test("tailwind.config.js defines all 13 consolidated dark-theme semantic tokens", () => {
    const configPath = path.resolve(__dirname, "..", "tailwind.config.js");
    const content = fs.readFileSync(configPath, "utf8");
    const requiredTokens = [
      "warm-bg",
      "surface",
      "border-subtle",
      "navy",
      "slate-body",
      "muted",
      "clinical-pine",
      "clinical-teal",
      "clinical-teal-pressed",
      "clinical-blue",
      "clinical-blue-pressed",
      "clinical-blue-light",
      "clinical-blue-border",
    ];
    for (const token of requiredTokens) {
      expect(content).toContain(`"${token}":`);
    }
  });

  test("askV2Handler has zero imports from mockRetrieval test fixture module", () => {
    const handlerPath = path.resolve(
      __dirname,
      "..",
      "backend",
      "askai",
      "askV2Handler.ts"
    );
    const content = fs.readFileSync(handlerPath, "utf8");
    expect(content).not.toContain("mockRetrieval");
  });

  test("practice-session retention activityId is idempotent on same UTC day", () => {
    const today = "2026-12-30";
    const activityId = "practice_MCQ_topic_1";

    const first = updateRetention(null, {
      activityId,
      progressDelta: 10,
      todayString: today,
    });
    expect(first.next.todayProgress).toBe(10);
    expect(first.next.streak).toBe(1);
    expect(first.streakIncremented).toBe(true);

    // Repeating same activity on the same day must NOT double-count progress or streak
    const second = updateRetention(first.next, {
      activityId,
      progressDelta: 10,
      todayString: today,
    });
    expect(second.next.todayProgress).toBe(10);
    expect(second.next.streak).toBe(1);
    expect(second.alreadyCompleted).toBe(true);
    expect(second.progressAdded).toBe(0);
    expect(second.streakIncremented).toBe(false);
  });

  test("getGlobalMasteryMetrics returns zeroed canonical defaults for empty user", () => {
    const metrics = practiceRepository.getGlobalMasteryMetrics("empty_user_id");
    expect(metrics).toEqual({
      totalConcepts: 0,
      mastered: 0,
      improving: 0,
      weak: 0,
      unseen: 0,
      totalAttempts: 0,
      correctAttempts: 0,
      accuracy: 0,
    });
  });

  test("knowledgeRepository exposes subjects, topics, and concepts consistently", () => {
    const subjects = knowledgeRepository.getAllSubjects();
    expect(subjects.length).toBeGreaterThan(0);
    const firstTopic = knowledgeRepository.getTopicsForSubject(subjects[0].id)[0];
    expect(firstTopic).toBeDefined();
    expect(knowledgeRepository.getConceptsForTopic(firstTopic.id).length).toBeGreaterThan(0);
  });
});
