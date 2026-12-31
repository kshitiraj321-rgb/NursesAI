/**
 * M5 — Adaptive Learning Engine
 *
 * Deterministic, explainable recommendations & question selection built on
 * top of M4's `StudentPerformanceSnapshot` and Gen 2 mastery/mistake records.
 *
 * Governance rules:
 * - Every recommendation includes an explicit human-readable `reason` and
 *   `contributingFactors`.
 * - Insufficient data is surfaced honestly (`BUILD_FOUNDATION`) rather than
 *   inventing fake scores.
 * - Selected questions carry explicit provenance labels so AI-generated or
 *   REVIEW_REQUIRED content is never presented as an official PYQ.
 */
import type {
  ConceptMasteryRecord,
  MistakeRecord,
  PracticeMode,
  PracticeQuestion,
} from "../types/practice";
import type { StudentPerformanceSnapshot } from "./performanceEngine";

export type AdaptiveActionType =
  | "REVIEW_MISTAKES"
  | "SPACED_REVIEW"
  | "REINFORCE_WEAK_CONCEPT"
  | "BUILD_FOUNDATION"
  | "MIXED_PRACTICE";

export interface AdaptiveRecommendation {
  recommendationId: string;
  action: AdaptiveActionType;
  priorityScore: number;
  conceptId?: string;
  topicId?: string;
  recommendedMode: PracticeMode;
  reason: string;
  contributingFactors: string[];
}

export interface AdaptiveSelectedQuestion {
  question: PracticeQuestion;
  selectionReason: string;
  priorityTier: 1 | 2 | 3 | 4;
  provenanceLabel: "OFFICIAL_PYQ" | "HUMAN_VERIFIED" | "REVIEW_REQUIRED_AI";
}

export function deriveProvenanceLabel(
  q: PracticeQuestion
): AdaptiveSelectedQuestion["provenanceLabel"] {
  const status = q.meta?.verificationStatus as string | undefined;
  const source = q.meta?.source as string | undefined;
  if (source && /pyq/i.test(source)) return "OFFICIAL_PYQ";
  if (status === "HUMAN_VERIFIED" || status === "PUBLISHED") return "HUMAN_VERIFIED";
  return "REVIEW_REQUIRED_AI";
}

/**
 * Produces a deterministic, explainable ordered list of adaptive learning
 * recommendations for a student based strictly on real Gen 2 evidence.
 */
export function buildAdaptiveRecommendations(input: {
  snapshot: StudentPerformanceSnapshot;
  mastery: ConceptMasteryRecord[];
  mistakes: MistakeRecord[];
  now?: Date;
  maxItems?: number;
}): AdaptiveRecommendation[] {
  const nowIso = (input.now ?? new Date()).toISOString();
  const maxItems = input.maxItems ?? 6;
  const recs: AdaptiveRecommendation[] = [];

  const userMistakes = input.mistakes.filter(
    (m) => m.userId === input.snapshot.userId && m.status !== "RESOLVED"
  );
  const userMastery = input.mastery.filter((m) => m.userId === input.snapshot.userId);

  // 1. Unresolved mistakes (highest priority)
  for (const m of [...userMistakes].sort((a, b) =>
    b.failureCount !== a.failureCount
      ? b.failureCount - a.failureCount
      : a.conceptId.localeCompare(b.conceptId)
  )) {
    const remaining = Math.max(0, 2 - m.consecutiveCorrect);
    recs.push({
      recommendationId: `rec_mistake_${m.conceptId}`,
      action: "REVIEW_MISTAKES",
      priorityScore: 100 + m.failureCount * 15,
      conceptId: m.conceptId,
      topicId: m.topicId,
      recommendedMode: m.conceptId ? "CONCEPT_CHECK" : "MCQ",
      reason: `Unresolved mistake (${m.failureCount} failure${m.failureCount === 1 ? "" : "s"}). Answer ${remaining} more correctly in a row to resolve.`,
      contributingFactors: [
        `status=${m.status}`,
        `failureCount=${m.failureCount}`,
        `consecutiveCorrect=${m.consecutiveCorrect}`,
      ],
    });
  }

  // 2. Spaced repetition due reviews
  for (const rec of userMastery) {
    if (rec.state === "MASTERED" && rec.nextReviewAt && rec.nextReviewAt <= nowIso) {
      recs.push({
        recommendationId: `rec_sr_${rec.conceptId}`,
        action: "SPACED_REVIEW",
        priorityScore: 80,
        conceptId: rec.conceptId,
        topicId: rec.topicId,
        recommendedMode: "MCQ",
        reason: `Due for spaced retention review (scheduled ${rec.nextReviewAt.slice(0, 10)}).`,
        contributingFactors: [
          `state=${rec.state}`,
          `nextReviewAt=${rec.nextReviewAt}`,
          `intervalDays=${rec.intervalDays}`,
        ],
      });
    }
  }

  // 3. Weak concepts from M4 learning gaps (not already in unresolved mistakes)
  const mistakeIds = new Set(userMistakes.map((m) => m.conceptId));
  for (const gap of input.snapshot.learningGaps) {
    if (mistakeIds.has(gap.conceptId)) continue;
    recs.push({
      recommendationId: `rec_gap_${gap.conceptId}`,
      action: "REINFORCE_WEAK_CONCEPT",
      priorityScore: 40 + Math.min(35, gap.priorityScore),
      conceptId: gap.conceptId,
      topicId: gap.topicId,
      recommendedMode: "CASE_RECOGNITION",
      reason: `Weak concept identified: ${gap.factors.join("; ")}.`,
      contributingFactors: gap.factors,
    });
  }

  // 4. Insufficient data guard — never fabricate weak topics
  if (recs.length === 0 && input.snapshot.globalConfidence === "INSUFFICIENT_DATA") {
    recs.push({
      recommendationId: "rec_foundation_start",
      action: "BUILD_FOUNDATION",
      priorityScore: 20,
      recommendedMode: "MCQ",
      reason:
        "Not enough attempt history yet to pinpoint weak concepts. Complete at least 3 practice attempts to unlock personalized targeting.",
      contributingFactors: [
        `totalAttempts=${input.snapshot.totalAttempts}`,
        `confidence=${input.snapshot.globalConfidence}`,
      ],
    });
  } else if (recs.length === 0) {
    recs.push({
      recommendationId: "rec_mixed_progression",
      action: "MIXED_PRACTICE",
      priorityScore: 10,
      recommendedMode: "MCQ",
      reason:
        "No active mistakes or due reviews right now. Continue mixed practice to strengthen retention across subjects.",
      contributingFactors: [
        `totalAttempts=${input.snapshot.totalAttempts}`,
        `trend=${input.snapshot.trend}`,
      ],
    });
  }

  return recs
    .sort((a, b) =>
      b.priorityScore !== a.priorityScore
        ? b.priorityScore - a.priorityScore
        : a.recommendationId.localeCompare(b.recommendationId)
    )
    .slice(0, Math.max(1, maxItems));
}

/**
 * Deterministically selects adaptive practice questions ordered by:
 *   Tier 1: Unresolved mistakes
 *   Tier 2: Spaced review due concepts
 *   Tier 3: Weak concepts from M4 learning gaps
 *   Tier 4: Remaining unseen/general questions
 */
export function selectAdaptiveQuestions(input: {
  questions: PracticeQuestion[];
  snapshot: StudentPerformanceSnapshot;
  mastery: ConceptMasteryRecord[];
  mistakes: MistakeRecord[];
  limit?: number;
  now?: Date;
}): AdaptiveSelectedQuestion[] {
  const limit = Math.max(0, input.limit ?? 10);
  if (limit === 0 || input.questions.length === 0) return [];

  const nowIso = (input.now ?? new Date()).toISOString();
  const activeMistakeConcepts = new Set(
    input.mistakes
      .filter((m) => m.userId === input.snapshot.userId && m.status !== "RESOLVED")
      .map((m) => m.conceptId)
  );
  const dueConcepts = new Set(
    input.mastery
      .filter(
        (m) =>
          m.userId === input.snapshot.userId &&
          m.state === "MASTERED" &&
          m.nextReviewAt &&
          m.nextReviewAt <= nowIso
      )
      .map((m) => m.conceptId)
  );
  const gapConcepts = new Set(input.snapshot.learningGaps.map((g) => g.conceptId));

  const scored: AdaptiveSelectedQuestion[] = input.questions.map((q) => {
    const provenanceLabel = deriveProvenanceLabel(q);
    if (activeMistakeConcepts.has(q.conceptId)) {
      return {
        question: q,
        priorityTier: 1,
        selectionReason: "Targets an unresolved mistake concept",
        provenanceLabel,
      };
    }
    if (dueConcepts.has(q.conceptId)) {
      return {
        question: q,
        priorityTier: 2,
        selectionReason: "Scheduled spaced-repetition review",
        provenanceLabel,
      };
    }
    if (gapConcepts.has(q.conceptId)) {
      return {
        question: q,
        priorityTier: 3,
        selectionReason: "Reinforces identified learning gap",
        provenanceLabel,
      };
    }
    return {
      question: q,
      priorityTier: 4,
      selectionReason: "Broadens curriculum coverage",
      provenanceLabel,
    };
  });

  scored.sort((a, b) =>
    a.priorityTier !== b.priorityTier
      ? a.priorityTier - b.priorityTier
      : a.question.id.localeCompare(b.question.id)
  );

  return scored.slice(0, limit);
}
