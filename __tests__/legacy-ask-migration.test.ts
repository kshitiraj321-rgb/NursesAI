import * as fs from "fs";
import * as path from "path";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(relPath), "utf8");
}

describe("Legacy AskAI migration (app/dailytopics.tsx & app/quiz.tsx)", () => {
  const dailyTopicsPath = "app/dailytopics.tsx";
  const quizPath = "app/quiz.tsx";

  describe("legacy /ask removal and V2 adoption", () => {
    it("app/dailytopics.tsx does not call the legacy /ask endpoint or axios directly", () => {
      const src = readRepoFile(dailyTopicsPath);
      expect(src).not.toMatch(/getApiUrl\(\s*["'`]\/ask["'`]\s*\)/);
      expect(src).not.toMatch(/["'`]\/ask["'`]/);
      expect(src).not.toMatch(/import\s+axios\s+from\s+["']axios["']/);
    });

    it("app/quiz.tsx does not call the legacy /ask endpoint or axios directly", () => {
      const src = readRepoFile(quizPath);
      expect(src).not.toMatch(/getApiUrl\(\s*["'`]\/ask["'`]\s*\)/);
      expect(src).not.toMatch(/["'`]\/ask["'`]/);
      expect(src).not.toMatch(/import\s+axios\s+from\s+["']axios["']/);
    });

    it("app/dailytopics.tsx imports and calls fetchAskAIV2", () => {
      const src = readRepoFile(dailyTopicsPath);
      expect(src).toMatch(/import\s*\{[^}]*fetchAskAIV2[^}]*\}\s*from\s*["']\.\.\/utils\/api\/askaiV2["']/);
      expect(src).toContain("fetchAskAIV2(");
    });

    it("app/quiz.tsx imports and calls fetchAskAIV2", () => {
      const src = readRepoFile(quizPath);
      expect(src).toMatch(/import\s*\{[^}]*fetchAskAIV2[^}]*\}\s*from\s*["']\.\.\/utils\/api\/askaiV2["']/);
      expect(src).toContain("fetchAskAIV2(");
    });
  });

  describe("honest evidence, safety refusal, conflict, and error states", () => {
    it("app/dailytopics.tsx handles INSUFFICIENT_EVIDENCE, SAFETY_REFUSAL, and conflict.potentialConflict with accessible alerts", () => {
      const src = readRepoFile(dailyTopicsPath);
      expect(src).toContain("INSUFFICIENT_EVIDENCE");
      expect(src).toContain("SAFETY_REFUSAL");
      expect(src).toContain("potentialConflict");
      expect(src).toContain('accessibilityRole="alert"');
      expect(src).toContain("Ionicons");
      expect(src).toContain("topicError");
      expect(src).toContain("quizNotice");
    });

    it("app/quiz.tsx handles INSUFFICIENT_EVIDENCE, SAFETY_REFUSAL, and conflict.potentialConflict with accessible alerts", () => {
      const src = readRepoFile(quizPath);
      expect(src).toContain("INSUFFICIENT_EVIDENCE");
      expect(src).toContain("SAFETY_REFUSAL");
      expect(src).toContain("potentialConflict");
      expect(src).toContain('accessibilityRole="alert"');
      expect(src).toContain("Ionicons");
      expect(src).toContain("quizNotice");
    });

    it("app/dailytopics.tsx exposes retry actions for failed topic and quiz requests", () => {
      const src = readRepoFile(dailyTopicsPath);
      expect(src).toContain("Retry Loading Topic");
      expect(src).toContain("Retry Generating Quiz");
      expect(src).not.toContain('content.includes("high demand")');
    });

    it("app/quiz.tsx exposes honest retry UI on AI quiz generation failure", () => {
      const src = readRepoFile(quizPath);
      expect(src).toContain("Retry Generation");
      expect(src).not.toContain("Our AI service is experiencing high demand");
    });
  });

  describe("domain invariants preserved", () => {
    it("app/dailytopics.tsx preserves save-aware completion and confetti gating", () => {
      const src = readRepoFile(dailyTopicsPath);
      expect(src).toContain("const markComplete = async (score: number | null): Promise<boolean>");
      expect(src).toContain("const ok = await markComplete(finalScore);");
      expect(src).toContain("if (ok) {");
      expect(src).toContain("setShowConfetti(true);");
    });

    it("app/quiz.tsx preserves Gen 1 Firestore collections and does not write to Gen 2 collections", () => {
      const src = readRepoFile(quizPath);
      expect(src).toContain('"quizResults"');
      expect(src).toContain('"topicProgress"');
      expect(src).toContain('"mistakeBank"');
      expect(src).not.toMatch(/collection\([^)]*["']attempts["']/);
      expect(src).not.toMatch(/doc\([^)]*["']attempts["']/);
      expect(src).not.toMatch(/doc\([^)]*["']mastery["']/);
      expect(src).not.toMatch(/doc\([^)]*["']mistakes["']/);
    });
  });
});
