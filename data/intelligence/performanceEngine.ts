/**
 * M4 — Student Performance Intelligence Engine
 *
 * Strict architectural boundaries:
 * 1. Computes immutable question-level analytics strictly from Gen 2
 *    `PracticeAttempt[]`, `MistakeRecord[]`, and `ConceptMasteryRecord[]`.
 * 2. Keeps Gen 1 `quizResults` session aggregates strictly separate via
 *    `summarizeLegacyQuizSessions()` — NEVER double-counts or merges them.
 * 3. Returns `null` / `"INSUFFICIENT_DATA"` when sample size is insufficient;
 *    never fabricates accuracy or mastery scores.
 */
import type {
  ConceptMasteryRecord,
  MistakeRecord,
  PracticeAttempt,
  PracticeMode,
} from "../types/practice";

export type PerformanceConfidence = "INSUFFICIENT_DATA" | "LOW" | "MEDIUM" | "HIGH";
export type PerformanceTrend = "improving" | "declining" | "stable" | "insufficient_data";

export interface PerformanceBucket {
  id: string;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracyPercent: number | null; // null when attempts === 0
  avgResponseTimeSeconds: number | null;
  medianResponseTimeSeconds: number | null;
  confidence: PerformanceConfidence;
}

export interface ConceptPerformanceBucket extends PerformanceBucket {
  topicId: string;
  subjectId: string;
  masteryState: ConceptMasteryRecord["state"] | "INSUFFICIENT_DATA";
  consecutiveCorrect: number;
  failureCount: number;
  unresolvedMistake: boolean;
}

export interface LearningGapItem {
  conceptId: string;
  topicId: string;
  subjectId: string;
  accuracyPercent: number | null;
  failureCount: number;
  priorityScore: number;
  factors: string[];
}

export interface ResponseTimeStats {
  validSamples: number;
  ignoredSamples: number;
  averageSeconds: number | null;
  medianSeconds: number | null;
  minSeconds: number | null;
  maxSeconds: number | null;
}

export interface StudentPerformanceSnapshot {
  userId: string;
  generatedAt: string;
  sourceBoundary: "GEN2_IMMUTABLE_ATTEMPTS_ONLY";
  totalAttempts: number;
  totalCorrect: number;
  totalIncorrect: number;
  globalAccuracyPercent: number | null;
  globalConfidence: PerformanceConfidence;
  trend: PerformanceTrend;
  responseTime: ResponseTimeStats;
  bySubject: Record<string, PerformanceBucket>;
  byTopic: Record<string, PerformanceBucket>;
  byMode: Record<string, PerformanceBucket>;
  byConcept: Record<string, ConceptPerformanceBucket>;
  repeatedMistakes: {
    conceptId: string;
    topicId: string;
    failureCount: number;
    status: MistakeRecord["status"];
  }[];
  learningGaps: LearningGapItem[];
  strongConcepts: string[];
}

export interface LegacyQuizResultLike {
  topic?: string;
  correctAnswers?: number;
  score?: number;
  totalQuestions?: number;
  total?: number;
}

export interface LegacySessionSummary {
  sourceBoundary: "GEN1_SESSION_AGGREGATES_ONLY";
  sessionCount: number;
  totalQuestionsReported: number;
  totalCorrectReported: number;
  sessionAccuracyPercent: number | null;
}

export const MIN_ATTEMPTS_FOR_CONFIDENCE = 3;
export const MIN_ATTEMPTS_FOR_TREND = 4;

function confidenceForAttempts(attempts: number): PerformanceConfidence {
  if (attempts < MIN_ATTEMPTS_FOR_CONFIDENCE) return "INSUFFICIENT_DATA";
  if (attempts >= 10) return "HIGH";
  if (attempts >= 5) return "MEDIUM";
  return "LOW";
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeResponseTimeStats(values: unknown[]): ResponseTimeStats {
  const valid: number[] = [];
  let ignoredSamples = 0;
  for (const v of values) {
    if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
      valid.push(v);
    } else {
      ignoredSamples++;
    }
  }
  if (valid.length === 0) {
    return {
      validSamples: 0,
      ignoredSamples,
      averageSeconds: null,
      medianSeconds: null,
      minSeconds: null,
      maxSeconds: null,
    };
  }
  valid.sort((a, b) => a - b);
  const sum = valid.reduce((acc, n) => acc + n, 0);
  const mid = Math.floor(valid.length / 2);
  const median =
    valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;

  return {
    validSamples: valid.length,
    ignoredSamples,
    averageSeconds: round1(sum / valid.length),
    medianSeconds: round1(median),
    minSeconds: valid[0],
    maxSeconds: valid[valid.length - 1],
  };
}

function buildBucket(id: string, attempts: PracticeAttempt[]): PerformanceBucket {
  const total = attempts.length;
  const correct = attempts.filter((a) => a.isCorrect).length;
  const rt = computeResponseTimeStats(attempts.map((a) => a.timeSpentSeconds));
  return {
    id,
    attempts: total,
    correct,
    incorrect: total - correct,
    accuracyPercent: total > 0 ? round1((correct / total) * 100) : null,
    avgResponseTimeSeconds: rt.averageSeconds,
    medianResponseTimeSeconds: rt.medianSeconds,
    confidence: confidenceForAttempts(total),
  };
}

function groupBy<T>(items: T[], keyFn: (item: T) => string): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const item of items) {
    const key = keyFn(item);
    if (!out[key]) out[key] = [];
    out[key].push(item);
  }
  return out;
}

/**
 * Compares the most recent half of attempts against the prior half.
 * Returns `"insufficient_data"` when fewer than 4 attempts exist.
 */
export function computePerformanceTrend(attempts: PracticeAttempt[]): PerformanceTrend {
  if (attempts.length < MIN_ATTEMPTS_FOR_TREND) return "insufficient_data";

  const sorted = [...attempts].sort((a, b) => {
    const ta = Date.parse(a.attemptedAt);
    const tb = Date.parse(b.attemptedAt);
    if (Number.isNaN(ta) && Number.isNaN(tb)) return a.id.localeCompare(b.id);
    if (Number.isNaN(ta)) return -1;
    if (Number.isNaN(tb)) return 1;
    return ta - tb;
  });

  const mid = Math.floor(sorted.length / 2);
  const prior = sorted.slice(0, mid);
  const recent = sorted.slice(mid);
  const priorAcc = (prior.filter((a) => a.isCorrect).length / prior.length) * 100;
  const recentAcc = (recent.filter((a) => a.isCorrect).length / recent.length) * 100;
  const delta = recentAcc - priorAcc;

  if (delta >= 5) return "improving";
  if (delta <= -5) return "declining";
  return "stable";
}

/**
 * Builds a deterministic, explainable Student Performance Snapshot from Gen 2
 * records belonging strictly to `userId` (owner-isolated).
 */
export function computeStudentPerformanceSnapshot(input: {
  userId: string;
  attempts: PracticeAttempt[];
  mistakes?: MistakeRecord[];
  mastery?: ConceptMasteryRecord[];
  now?: Date;
}): StudentPerformanceSnapshot {
  const userAttempts = input.attempts.filter((a) => a.userId === input.userId);
  const userMistakes = (input.mistakes ?? []).filter((m) => m.userId === input.userId);
  const userMastery = (input.mastery ?? []).filter((m) => m.userId === input.userId);

  const mistakeByConcept = new Map<string, MistakeRecord>();
  for (const m of userMistakes) mistakeByConcept.set(m.conceptId, m);

  const masteryByConcept = new Map<string, ConceptMasteryRecord>();
  for (const m of userMastery) masteryByConcept.set(m.conceptId, m);

  const totalAttempts = userAttempts.length;
  const totalCorrect = userAttempts.filter((a) => a.isCorrect).length;
  const globalAccuracyPercent =
    totalAttempts > 0 ? round1((totalCorrect / totalAttempts) * 100) : null;

  const bySubject: Record<string, PerformanceBucket> = {};
  for (const [id, group] of Object.entries(
    groupBy(userAttempts, (a) => a.subjectId || "subj_unclassified")
  )) {
    bySubject[id] = buildBucket(id, group);
  }

  const byTopic: Record<string, PerformanceBucket> = {};
  for (const [id, group] of Object.entries(groupBy(userAttempts, (a) => a.topicId || "topic_unclassified"))) {
    byTopic[id] = buildBucket(id, group);
  }

  const byMode: Record<string, PerformanceBucket> = {};
  for (const [id, group] of Object.entries(
    groupBy(userAttempts, (a) => (a.mode as PracticeMode) || "MCQ")
  )) {
    byMode[id] = buildBucket(id, group);
  }

  const conceptGroups = groupBy(userAttempts, (a) => a.conceptId);
  const allConceptIds = new Set<string>([
    ...Object.keys(conceptGroups),
    ...mistakeByConcept.keys(),
    ...masteryByConcept.keys(),
  ]);

  const byConcept: Record<string, ConceptPerformanceBucket> = {};
  const learningGaps: LearningGapItem[] = [];
  const strongConcepts: string[] = [];

  for (const conceptId of allConceptIds) {
    const group = conceptGroups[conceptId] ?? [];
    const base = buildBucket(conceptId, group);
    const masteryRec = masteryByConcept.get(conceptId);
    const mistakeRec = mistakeByConcept.get(conceptId);

    const topicId =
      group[0]?.topicId ?? masteryRec?.topicId ?? mistakeRec?.topicId ?? "topic_unclassified";
    const subjectId = group[0]?.subjectId ?? masteryRec?.subjectId ?? "subj_unclassified";
    const failureCount = mistakeRec?.failureCount ?? 0;
    const unresolvedMistake = Boolean(mistakeRec && mistakeRec.status !== "RESOLVED");

    const effectiveMasteryState: ConceptPerformanceBucket["masteryState"] =
      base.attempts >= MIN_ATTEMPTS_FOR_CONFIDENCE && masteryRec
        ? masteryRec.state
        : masteryRec && masteryRec.totalAttempts >= MIN_ATTEMPTS_FOR_CONFIDENCE
          ? masteryRec.state
          : "INSUFFICIENT_DATA";

    byConcept[conceptId] = {
      ...base,
      topicId,
      subjectId,
      masteryState: effectiveMasteryState,
      consecutiveCorrect: masteryRec?.consecutiveCorrect ?? 0,
      failureCount,
      unresolvedMistake,
    };

    const factors: string[] = [];
    let priorityScore = 0;

    if (unresolvedMistake) {
      priorityScore += failureCount * 20;
      factors.push(`${failureCount} unresolved failure${failureCount === 1 ? "" : "s"}`);
    }
    if (base.accuracyPercent !== null && base.accuracyPercent < 60 && base.attempts >= 1) {
      priorityScore += Math.round(100 - base.accuracyPercent);
      factors.push(`${base.accuracyPercent}% accuracy (${base.attempts} attempt${base.attempts === 1 ? "" : "s"})`);
    }
    if (effectiveMasteryState === "WEAK") {
      priorityScore += 25;
      factors.push("Weak mastery state");
    }

    if (priorityScore > 0) {
      learningGaps.push({
        conceptId,
        topicId,
        subjectId,
        accuracyPercent: base.accuracyPercent,
        failureCount,
        priorityScore,
        factors,
      });
    } else if (
      effectiveMasteryState === "MASTERED" ||
      (base.accuracyPercent !== null && base.accuracyPercent >= 80 && base.attempts >= MIN_ATTEMPTS_FOR_CONFIDENCE)
    ) {
      strongConcepts.push(conceptId);
    }
  }

  learningGaps.sort((a, b) =>
    b.priorityScore !== a.priorityScore
      ? b.priorityScore - a.priorityScore
      : a.conceptId.localeCompare(b.conceptId)
  );
  strongConcepts.sort();

  const repeatedMistakes = userMistakes
    .filter((m) => m.failureCount >= 2)
    .map((m) => ({
      conceptId: m.conceptId,
      topicId: m.topicId,
      failureCount: m.failureCount,
      status: m.status,
    }))
    .sort((a, b) =>
      b.failureCount !== a.failureCount
        ? b.failureCount - a.failureCount
        : a.conceptId.localeCompare(b.conceptId)
    );

  return {
    userId: input.userId,
    generatedAt: (input.now ?? new Date()).toISOString(),
    sourceBoundary: "GEN2_IMMUTABLE_ATTEMPTS_ONLY",
    totalAttempts,
    totalCorrect,
    totalIncorrect: totalAttempts - totalCorrect,
    globalAccuracyPercent,
    globalConfidence: confidenceForAttempts(totalAttempts),
    trend: computePerformanceTrend(userAttempts),
    responseTime: computeResponseTimeStats(userAttempts.map((a) => a.timeSpentSeconds)),
    bySubject,
    byTopic,
    byMode,
    byConcept,
    repeatedMistakes,
    learningGaps,
    strongConcepts,
  };
}

/**
 * Strictly read-only summary for Gen 1 `quizResults` session aggregates.
 * Never mixed into Gen 2 question-level `attempts`.
 */
export function summarizeLegacyQuizSessions(
  sessions: LegacyQuizResultLike[]
): LegacySessionSummary {
  let totalQuestionsReported = 0;
  let totalCorrectReported = 0;
  let validSessions = 0;

  for (const s of sessions) {
    const total = Number(s?.totalQuestions ?? s?.total ?? 0);
    const correct = Number(s?.correctAnswers ?? s?.score ?? 0);
    if (!Number.isFinite(total) || total <= 0) continue;
    if (!Number.isFinite(correct) || correct < 0) continue;
    validSessions++;
    totalQuestionsReported += total;
    totalCorrectReported += Math.min(correct, total);
  }

  return {
    sourceBoundary: "GEN1_SESSION_AGGREGATES_ONLY",
    sessionCount: validSessions,
    totalQuestionsReported,
    totalCorrectReported,
    sessionAccuracyPercent:
      totalQuestionsReported > 0
        ? round1((totalCorrectReported / totalQuestionsReported) * 100)
        : null,
  };
}
