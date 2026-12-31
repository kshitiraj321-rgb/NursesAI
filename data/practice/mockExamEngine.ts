/**
 * B-004 — Timed NORCET Mock Exam Simulator Engine (Pure Deterministic TS)
 *
 * NOTE: Configurable defaults (e.g., 10/20/30 questions, 10/20/30/45 min) are
 * study-simulator conveniences and are NOT represented as official AIIMS NORCET
 * examination specifications.
 *
 * Preserves Gen 1 / Gen 2 boundaries:
 * - Emits immutable Gen 2 `PracticeAttempt[]` records (with `subjectId`,
 *   `topicId`, `conceptId`, `mode`, `timeSpentSeconds`) when submitted.
 * - Never mutates historical question bank content or Gen 1 `quizResults`.
 * - Tracks question provenance explicitly (`OFFICIAL_PYQ`, `HUMAN_VERIFIED`,
 *   `REVIEW_REQUIRED_AI`).
 */
import type { PracticeAttempt, PracticeQuestion } from "../types/practice";
import { deriveProvenanceLabel } from "../intelligence/adaptiveEngine";
import { generateAttemptId } from "./attemptUtils";

export type MockQuestionStatus =
  | "unanswered"
  | "answered"
  | "marked"
  | "answered_marked";

export type TimeWarningLevel = "normal" | "warning_5m" | "critical_1m" | "expired";
export type MockSubmissionReason = "manual" | "timeout";

export interface MockExamConfig {
  durationMinutes: number;
  questionCount: number;
}

export interface MockExamState {
  sessionId: string;
  userId: string;
  startedAtMs: number;
  durationMs: number;
  currentIndex: number;
  questions: PracticeQuestion[];
  /** Selected option index by questionId (undefined when unanswered). */
  answers: Record<string, number>;
  /** Accumulated per-question elapsed seconds by questionId. */
  questionTimesSec?: Record<string, number>;
  /** Set of questionIds marked for review (stored as array for JSON safety). */
  markedForReview: string[];
  submitted: boolean;
  submissionReason?: MockSubmissionReason;
  submittedAtMs?: number;
}

export interface MockSubjectSummary {
  subjectId: string;
  total: number;
  answered: number;
  correct: number;
  incorrect: number;
  unanswered: number;
  accuracyPercent: number | null;
}

export interface MockExamSummary {
  sessionId: string;
  submissionReason: MockSubmissionReason;
  totalQuestions: number;
  answeredCount: number;
  unansweredCount: number;
  markedCount: number;
  correctCount: number;
  incorrectCount: number;
  scorePercent: number;
  accuracyPercent: number | null; // null if 0 answered
  elapsedSeconds: number;
  remainingSeconds: number;
  avgSecondsPerAnswered: number | null;
  bySubject: MockSubjectSummary[];
  provenanceCounts: Record<"OFFICIAL_PYQ" | "HUMAN_VERIFIED" | "REVIEW_REQUIRED_AI", number>;
}

export const DEFAULT_MOCK_DURATION_OPTIONS = [10, 20, 30, 45] as const;
export const DEFAULT_MOCK_COUNT_OPTIONS = [10, 20, 30] as const;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleQuestions(
  items: PracticeQuestion[],
  rng: () => number
): PracticeQuestion[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

export function createMockExamSession(input: {
  userId: string;
  availableQuestions: PracticeQuestion[];
  config: MockExamConfig;
  nowMs?: number;
  sessionId?: string;
  seed?: number;
}): MockExamState {
  const safeCount = Math.max(1, Math.min(Math.floor(input.config.questionCount), input.availableQuestions.length));
  const safeDurationMin = Math.max(1, Math.floor(input.config.durationMinutes));
  const rng = typeof input.seed === "number" && Number.isFinite(input.seed)
    ? mulberry32(input.seed)
    : Math.random;
  const selected = shuffleQuestions(input.availableQuestions, rng).slice(0, safeCount);
  const nowMs = input.nowMs ?? Date.now();

  return {
    sessionId: input.sessionId ?? generateAttemptId("mock"),
    userId: input.userId,
    startedAtMs: nowMs,
    durationMs: safeDurationMin * 60 * 1000,
    currentIndex: 0,
    questions: selected,
    answers: {},
    questionTimesSec: {},
    markedForReview: [],
    submitted: false,
  };
}

export function getRemainingSeconds(state: MockExamState, nowMs: number = Date.now()): number {
  const endRef = state.submitted && state.submittedAtMs ? state.submittedAtMs : nowMs;
  const elapsedMs = Math.max(0, endRef - state.startedAtMs);
  return Math.max(0, Math.ceil((state.durationMs - elapsedMs) / 1000));
}

export function getElapsedSeconds(state: MockExamState, nowMs: number = Date.now()): number {
  const endRef = state.submitted && state.submittedAtMs ? state.submittedAtMs : nowMs;
  const rawSec = Math.max(0, Math.round((endRef - state.startedAtMs) / 1000));
  return Math.min(rawSec, Math.round(state.durationMs / 1000));
}

export function getTimeWarningLevel(remainingSeconds: number): TimeWarningLevel {
  if (remainingSeconds <= 0) return "expired";
  if (remainingSeconds <= 60) return "critical_1m";
  if (remainingSeconds <= 300) return "warning_5m";
  return "normal";
}

export function formatCountdown(remainingSeconds: number): string {
  const clamped = Math.max(0, Math.floor(remainingSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function getQuestionStatus(
  state: MockExamState,
  questionId: string
): MockQuestionStatus {
  const answered = state.answers[questionId] !== undefined;
  const marked = state.markedForReview.includes(questionId);
  if (answered && marked) return "answered_marked";
  if (answered) return "answered";
  if (marked) return "marked";
  return "unanswered";
}

export function selectMockAnswer(
  state: MockExamState,
  questionId: string,
  optionIndex: number
): MockExamState {
  if (state.submitted) return state;
  if (!Number.isInteger(optionIndex) || optionIndex < 0) return state;
  return {
    ...state,
    answers: {
      ...state.answers,
      [questionId]: optionIndex,
    },
  };
}

export function clearMockAnswer(state: MockExamState, questionId: string): MockExamState {
  if (state.submitted) return state;
  if (state.answers[questionId] === undefined) return state;
  const nextAnswers = { ...state.answers };
  delete nextAnswers[questionId];
  return { ...state, answers: nextAnswers };
}

export function toggleMockMarkForReview(
  state: MockExamState,
  questionId: string
): MockExamState {
  if (state.submitted) return state;
  const exists = state.markedForReview.includes(questionId);
  return {
    ...state,
    markedForReview: exists
      ? state.markedForReview.filter((id) => id !== questionId)
      : [...state.markedForReview, questionId],
  };
}

export function navigateMockTo(state: MockExamState, index: number): MockExamState {
  if (state.questions.length === 0) return state;
  const clamped = Math.max(0, Math.min(index, state.questions.length - 1));
  return { ...state, currentIndex: clamped };
}

export function addQuestionTime(
  state: MockExamState,
  questionId: string,
  seconds: number
): MockExamState {
  if (state.submitted || !questionId) return state;
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  const prev = state.questionTimesSec?.[questionId] ?? 0;
  return {
    ...state,
    questionTimesSec: {
      ...(state.questionTimesSec ?? {}),
      [questionId]: Math.round((prev + seconds) * 10) / 10,
    },
  };
}

/**
 * Idempotent submission (manual or timeout). Once submitted, subsequent calls
 * return the exact same state without overwriting submission metadata.
 */
export function submitMockExam(
  state: MockExamState,
  reason: MockSubmissionReason,
  nowMs: number = Date.now()
): MockExamState {
  if (state.submitted) return state;
  return {
    ...state,
    submitted: true,
    submissionReason: reason,
    submittedAtMs: nowMs,
  };
}

export function summarizeMockExam(
  state: MockExamState,
  nowMs: number = Date.now()
): MockExamSummary {
  let answeredCount = 0;
  let correctCount = 0;
  let incorrectCount = 0;

  const subjectMap = new Map<string, MockSubjectSummary>();
  const provenanceCounts: MockExamSummary["provenanceCounts"] = {
    OFFICIAL_PYQ: 0,
    HUMAN_VERIFIED: 0,
    REVIEW_REQUIRED_AI: 0,
  };

  for (const q of state.questions) {
    const prov = deriveProvenanceLabel(q);
    provenanceCounts[prov]++;

    const sid = q.subjectId || "subj_unclassified";
    if (!subjectMap.has(sid)) {
      subjectMap.set(sid, {
        subjectId: sid,
        total: 0,
        answered: 0,
        correct: 0,
        incorrect: 0,
        unanswered: 0,
        accuracyPercent: null,
      });
    }
    const bucket = subjectMap.get(sid)!;
    bucket.total++;

    const sel = state.answers[q.id];
    if (sel === undefined) {
      bucket.unanswered++;
      continue;
    }

    answeredCount++;
    bucket.answered++;
    if (sel === q.correctOptionIndex) {
      correctCount++;
      bucket.correct++;
    } else {
      incorrectCount++;
      bucket.incorrect++;
    }
  }

  for (const bucket of subjectMap.values()) {
    bucket.accuracyPercent =
      bucket.answered > 0
        ? Math.round((bucket.correct / bucket.answered) * 1000) / 10
        : null;
  }

  const totalQuestions = state.questions.length;
  const elapsedSeconds = getElapsedSeconds(state, nowMs);
  const remainingSeconds = getRemainingSeconds(state, nowMs);

  return {
    sessionId: state.sessionId,
    submissionReason: state.submissionReason ?? "manual",
    totalQuestions,
    answeredCount,
    unansweredCount: totalQuestions - answeredCount,
    markedCount: state.markedForReview.length,
    correctCount,
    incorrectCount,
    scorePercent:
      totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 1000) / 10 : 0,
    accuracyPercent:
      answeredCount > 0 ? Math.round((correctCount / answeredCount) * 1000) / 10 : null,
    elapsedSeconds,
    remainingSeconds,
    avgSecondsPerAnswered:
      answeredCount > 0 ? Math.round((elapsedSeconds / answeredCount) * 10) / 10 : null,
    bySubject: Array.from(subjectMap.values()).sort((a, b) =>
      a.subjectId.localeCompare(b.subjectId)
    ),
    provenanceCounts,
  };
}

/**
 * Converts answered mock exam items into immutable Gen 2 PracticeAttempt records
 * so M4 Performance Intelligence & M5 Adaptive Learning stay accurate.
 */
export function buildAttemptsFromMockExam(
  state: MockExamState,
  attemptedAtIso: string = new Date().toISOString()
): PracticeAttempt[] {
  const answeredCount = Object.keys(state.answers).length;
  const avgTime =
    answeredCount > 0 ? Math.round(getElapsedSeconds(state) / answeredCount) : 0;

  const out: PracticeAttempt[] = [];
  for (const q of state.questions) {
    const selected = state.answers[q.id];
    if (selected === undefined) continue;
    const perQuestionTime = state.questionTimesSec?.[q.id];
    const resolvedTime =
      typeof perQuestionTime === "number" && Number.isFinite(perQuestionTime) && perQuestionTime >= 0
        ? Math.round(perQuestionTime)
        : avgTime;
    out.push({
      id: `${state.sessionId}_${q.id}`,
      userId: state.userId,
      questionId: q.id,
      conceptId: q.conceptId,
      topicId: q.topicId,
      subjectId: q.subjectId,
      mode: q.mode,
      selectedOptionIndex: selected,
      correctOptionIndex: q.correctOptionIndex,
      isCorrect: selected === q.correctOptionIndex,
      timeSpentSeconds: resolvedTime,
      attemptedAt: attemptedAtIso,
    });
  }
  return out;
}

/** Safe JSON serialization/deserialization for interrupted-session recovery. */
export function serializeMockExamState(state: MockExamState): string {
  return JSON.stringify(state);
}

export function restoreMockExamState(raw: string | null | undefined): MockExamState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<MockExamState>;
    if (
      !parsed ||
      typeof parsed.sessionId !== "string" ||
      !parsed.sessionId.trim() ||
      typeof parsed.userId !== "string" ||
      !parsed.userId.trim() ||
      typeof parsed.startedAtMs !== "number" ||
      !Number.isFinite(parsed.startedAtMs) ||
      typeof parsed.durationMs !== "number" ||
      !Number.isFinite(parsed.durationMs) ||
      parsed.durationMs <= 0 ||
      !Array.isArray(parsed.questions) ||
      parsed.questions.length === 0 ||
      typeof parsed.submitted !== "boolean"
    ) {
      return null;
    }
    const maxIdx = parsed.questions.length - 1;
    const rawIdx = typeof parsed.currentIndex === "number" && Number.isInteger(parsed.currentIndex)
      ? parsed.currentIndex
      : 0;
    return {
      sessionId: parsed.sessionId,
      userId: parsed.userId,
      startedAtMs: parsed.startedAtMs,
      durationMs: parsed.durationMs,
      currentIndex: Math.max(0, Math.min(rawIdx, maxIdx)),
      questions: parsed.questions,
      answers: parsed.answers && typeof parsed.answers === "object" && !Array.isArray(parsed.answers)
        ? parsed.answers
        : {},
      questionTimesSec:
        parsed.questionTimesSec &&
        typeof parsed.questionTimesSec === "object" &&
        !Array.isArray(parsed.questionTimesSec)
          ? parsed.questionTimesSec
          : {},
      markedForReview: Array.isArray(parsed.markedForReview) ? parsed.markedForReview : [],
      submitted: parsed.submitted,
      submissionReason: parsed.submissionReason,
      submittedAtMs:
        typeof parsed.submittedAtMs === "number" && Number.isFinite(parsed.submittedAtMs)
          ? parsed.submittedAtMs
          : undefined,
    };
  } catch {
    return null;
  }
}
