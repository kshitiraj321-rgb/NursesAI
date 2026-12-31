import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, ScrollView, Text, TouchableOpacity, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useRouter } from "expo-router";
import { useAuth } from "../context/AuthContext";
import { practiceRepository } from "../data/practice/repository";
import { deriveProvenanceLabel } from "../data/intelligence/adaptiveEngine";
import {
  addQuestionTime,
  buildAttemptsFromMockExam,
  clearMockAnswer,
  createMockExamSession,
  DEFAULT_MOCK_COUNT_OPTIONS,
  DEFAULT_MOCK_DURATION_OPTIONS,
  formatCountdown,
  getQuestionStatus,
  getRemainingSeconds,
  getTimeWarningLevel,
  navigateMockTo,
  restoreMockExamState,
  selectMockAnswer,
  serializeMockExamState,
  submitMockExam,
  summarizeMockExam,
  toggleMockMarkForReview,
  type MockExamState,
} from "../data/practice/mockExamEngine";
import { AppScreen } from "../components/ui/AppScreen";
import { AppHeader } from "../components/ui/AppHeader";
import { PrimaryButton } from "../components/ui/PrimaryButton";
import { Pill } from "../components/ui/Pill";
import { AuthRequiredState } from "../components/ui/AuthRequiredState";

interface MockExamHistoryRecord {
  sessionId: string;
  completedAtIso: string;
  correctCount: number;
  totalQuestions: number;
  scorePercent: number;
  elapsedSeconds: number;
  submissionReason: "manual" | "timeout";
}

function storageKeyForUser(userId: string): string {
  return `nurseai_mock_exam_${userId}`;
}

function historyKeyForUser(userId: string): string {
  return `nurseai_mock_exam_history_${userId}`;
}

export default function MockExamScreen() {
  const router = useRouter();
  const { uid: userId } = useAuth();
  const [durationMinutes, setDurationMinutes] = useState<number>(20);
  const [questionCount, setQuestionCount] = useState<number>(10);
  const [examState, setExamState] = useState<MockExamState | null>(null);
  const [showPalette, setShowPalette] = useState(false);
  const [showReviewList, setShowReviewList] = useState(false);
  const [tickNowMs, setTickNowMs] = useState<number>(0);
  const [recoveredNotice, setRecoveredNotice] = useState(false);
  const [persistedCount, setPersistedCount] = useState<number | null>(null);
  const [localOnlyCount, setLocalOnlyCount] = useState<number>(0);
  const [recentHistory, setRecentHistory] = useState<MockExamHistoryRecord[]>([]);
  const submittedLockRef = useRef(false);
  const questionEnteredAtRef = useRef<number>(0);

  const availableQuestions = useMemo(() => practiceRepository.getAllQuestions(), []);

  // Load recent mock exam history for this user
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void AsyncStorage.getItem(historyKeyForUser(userId))
      .then((raw) => {
        if (!active || !raw) return;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setRecentHistory(parsed.slice(0, 10));
        }
      })
      .catch(() => {
        // Ignore corrupt local history
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const flushCurrentQuestionTime = useCallback((state: MockExamState, nowMs: number): MockExamState => {
    const q = state.questions[state.currentIndex];
    if (!q || questionEnteredAtRef.current <= 0) return state;
    const deltaSec = Math.max(0, (nowMs - questionEnteredAtRef.current) / 1000);
    questionEnteredAtRef.current = nowMs;
    return addQuestionTime(state, q.id, deltaSec);
  }, []);

  const handleNavigateTo = useCallback((nextIndex: number) => {
    const now = Date.now();
    const enteredAt = questionEnteredAtRef.current;
    const deltaSec = enteredAt > 0 ? Math.max(0, (now - enteredAt) / 1000) : 0;
    questionEnteredAtRef.current = now;
    setExamState((prev) => {
      if (!prev || prev.submitted) return prev;
      const q = prev.questions[prev.currentIndex];
      const withTime = q && deltaSec > 0 ? addQuestionTime(prev, q.id, deltaSec) : prev;
      return navigateMockTo(withTime, nextIndex);
    });
  }, []);

  const finalizeSubmission = useCallback(
    async (current: MockExamState, reason: "manual" | "timeout") => {
      if (submittedLockRef.current || current.submitted) return;
      submittedLockRef.current = true;
      const nowMs = Date.now();
      const withFinalTime = flushCurrentQuestionTime(current, nowMs);
      const finished = submitMockExam(withFinalTime, reason, nowMs);
      setExamState(finished);
      setTickNowMs(nowMs);
      setShowPalette(false);

      const summary = summarizeMockExam(finished, nowMs);
      const historyEntry: MockExamHistoryRecord = {
        sessionId: finished.sessionId,
        completedAtIso: new Date(nowMs).toISOString(),
        correctCount: summary.correctCount,
        totalQuestions: summary.totalQuestions,
        scorePercent: summary.scorePercent,
        elapsedSeconds: summary.elapsedSeconds,
        submissionReason: summary.submissionReason,
      };
      try {
        const prevRaw = await AsyncStorage.getItem(historyKeyForUser(finished.userId));
        const prevList: MockExamHistoryRecord[] = prevRaw ? JSON.parse(prevRaw) : [];
        const updated = [historyEntry, ...(Array.isArray(prevList) ? prevList : [])].slice(0, 10);
        await AsyncStorage.setItem(historyKeyForUser(finished.userId), JSON.stringify(updated));
        setRecentHistory(updated);
      } catch {
        // Non-fatal local history persistence failure
      }

      const attempts = buildAttemptsFromMockExam(finished, new Date(nowMs).toISOString());
      let persisted = 0;
      let localOnly = 0;
      for (const att of attempts) {
        const res = await practiceRepository.recordAttempt(att);
        if (res.persistenceError) {
          localOnly++;
        } else {
          persisted++;
        }
      }
      setPersistedCount(persisted);
      setLocalOnlyCount(localOnly);
    },
    [flushCurrentQuestionTime]
  );

  // Recover an interrupted active mock exam if saved locally for this user
  useEffect(() => {
    if (!userId) return;
    let active = true;
    void AsyncStorage.getItem(storageKeyForUser(userId))
      .then((raw) => {
        if (!active) return;
        const restored = restoreMockExamState(raw);
        if (restored && restored.userId === userId && !restored.submitted) {
          const now = Date.now();
          setTickNowMs(now);
          questionEnteredAtRef.current = now;
          if (getRemainingSeconds(restored, now) <= 0) {
            // Expired while backgrounded/closed — finalize so attempts & history persist
            void finalizeSubmission(restored, "timeout");
          } else {
            setExamState(restored);
          }
          setRecoveredNotice(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userId, finalizeSubmission]);

  // Persist snapshot whenever exam state changes while in progress
  useEffect(() => {
    if (!userId || !examState) return;
    if (examState.submitted) {
      void AsyncStorage.removeItem(storageKeyForUser(userId)).catch(() => {});
      return;
    }
    void AsyncStorage.setItem(
      storageKeyForUser(userId),
      serializeMockExamState(examState)
    ).catch(() => {});
  }, [userId, examState]);

  // Drift-free 1-second timer tick and automatic submit on timeout
  useEffect(() => {
    if (!examState || examState.submitted) return;
    const id = setInterval(() => {
      const now = Date.now();
      setTickNowMs(now);
      if (getRemainingSeconds(examState, now) <= 0) {
        void finalizeSubmission(examState, "timeout");
      }
    }, 1000);
    return () => clearInterval(id);
  }, [examState, finalizeSubmission]);

  if (!userId) return <AuthRequiredState title="Timed Mock Exam" showBack />;

  const handleStartExam = () => {
    submittedLockRef.current = false;
    setPersistedCount(null);
    setLocalOnlyCount(0);
    setRecoveredNotice(false);
    const now = Date.now();
    questionEnteredAtRef.current = now;
    const session = createMockExamSession({
      userId,
      availableQuestions,
      config: { durationMinutes, questionCount },
      nowMs: now,
    });
    setTickNowMs(now);
    setExamState(session);
  };

  const handleManualSubmit = () => {
    if (!examState || examState.submitted) return;
    const answered = Object.keys(examState.answers).length;
    const unanswered = examState.questions.length - answered;
    Alert.alert(
      "Submit Mock Exam",
      `Answered: ${answered}\nUnanswered: ${unanswered}\nMarked for Review: ${examState.markedForReview.length}\n\nSubmit now?`,
      [
        { text: "Keep Reviewing", style: "cancel" },
        {
          text: "Submit Exam",
          onPress: () => void finalizeSubmission(examState, "manual"),
        },
      ]
    );
  };

  // Phase 1: Setup Screen
  if (!examState) {
    const maxAvail = availableQuestions.length;
    return (
      <AppScreen scrollable edges={["top", "bottom"]}>
        <AppHeader
          title="NORCET Mock Simulator"
          subtitle="Configurable timed practice simulator"
          showBack
        />

        <View className="bg-[#241A09] border border-[#D97706] rounded-2xl p-4 mb-5">
          <Text className="text-[#FDE68A] font-bold text-xs uppercase tracking-wider mb-1">
            Simulator Notice
          </Text>
          <Text className="text-[#FEF3C7] text-xs leading-5">
            Duration and question-count options below are configurable study defaults — NOT
            official AIIMS NORCET examination rules. Question provenance is shown on every item.
          </Text>
        </View>

        <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-5 mb-5">
          <Text className="text-[#4EDEA3] text-xs font-bold uppercase tracking-wider mb-3">
            Question Count (Available: {maxAvail})
          </Text>
          <View className="flex-row flex-wrap gap-2 mb-5">
            {DEFAULT_MOCK_COUNT_OPTIONS.map((count) => {
              const effective = Math.min(count, maxAvail);
              const active = questionCount === count;
              return (
                <TouchableOpacity
                  key={count}
                  onPress={() => setQuestionCount(count)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Select ${effective} questions`}
                  className={`px-4 py-2.5 rounded-xl border ${
                    active
                      ? "bg-[#4EDEA3]/20 border-[#4EDEA3]"
                      : "bg-[#09141E] border-[#2A3F55]"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      active ? "text-[#4EDEA3]" : "text-[#94A3B8]"
                    }`}
                  >
                    {effective} Qs
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text className="text-[#4EDEA3] text-xs font-bold uppercase tracking-wider mb-3">
            Time Limit (Minutes)
          </Text>
          <View className="flex-row flex-wrap gap-2 mb-5">
            {DEFAULT_MOCK_DURATION_OPTIONS.map((mins) => {
              const active = durationMinutes === mins;
              return (
                <TouchableOpacity
                  key={mins}
                  onPress={() => setDurationMinutes(mins)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`Select ${mins} minutes`}
                  className={`px-4 py-2.5 rounded-xl border ${
                    active
                      ? "bg-[#4EDEA3]/20 border-[#4EDEA3]"
                      : "bg-[#09141E] border-[#2A3F55]"
                  }`}
                >
                  <Text
                    className={`text-xs font-bold ${
                      active ? "text-[#4EDEA3]" : "text-[#94A3B8]"
                    }`}
                  >
                    {mins} min
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <PrimaryButton
            label="Start Timed Mock Exam"
            variant="emerald"
            onPress={handleStartExam}
            disabled={maxAvail === 0}
          />
        </View>

        {recentHistory.length > 0 && (
          <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-4 mb-6">
            <Text className="text-[#4EDEA3] text-xs font-bold uppercase tracking-wider mb-3">
              Recent Mock Exams ({recentHistory.length})
            </Text>
            {recentHistory.slice(0, 5).map((item) => (
              <View
                key={item.sessionId}
                className="flex-row items-center justify-between py-2.5 border-b border-[#1F3144] last:border-b-0"
              >
                <View className="flex-1 mr-2">
                  <Text className="text-[#D8E4F2] text-xs font-semibold">
                    {item.correctCount}/{item.totalQuestions} ({item.scorePercent}%)
                  </Text>
                  <Text className="text-[#94A3B8] text-[10px] mt-0.5">
                    {item.completedAtIso.slice(0, 10)} • {formatCountdown(item.elapsedSeconds)} •{" "}
                    {item.submissionReason === "timeout" ? "Auto-submitted" : "Manual"}
                  </Text>
                </View>
                <Pill
                  label={`${item.scorePercent}%`}
                  variant={item.scorePercent >= 70 ? "success" : "warning"}
                  size="sm"
                />
              </View>
            ))}
          </View>
        )}
      </AppScreen>
    );
  }

  // Phase 3: Summary & Performance Breakdown
  if (examState.submitted) {
    const summary = summarizeMockExam(examState, tickNowMs || examState.submittedAtMs);
    return (
      <AppScreen scrollable edges={["top", "bottom"]}>
        <AppHeader
          title="Mock Exam Summary"
          subtitle={`Submitted (${summary.submissionReason.toUpperCase()})`}
          showBack
        />

        <View className="bg-[#16212B] border border-[#4EDEA3]/40 rounded-2xl p-5 mb-4">
          <View className="flex-row justify-between items-center mb-3">
            <Text className="text-[#4EDEA3] text-xs font-bold uppercase tracking-wider">
              Overall Score
            </Text>
            <Pill
              label={summary.submissionReason === "timeout" ? "Auto-Submitted" : "Completed"}
              variant={summary.submissionReason === "timeout" ? "warning" : "success"}
              size="sm"
            />
          </View>
          <Text className="text-[#D8E4F2] text-4xl font-extrabold mb-1">
            {summary.correctCount} / {summary.totalQuestions}
          </Text>
          <Text className="text-[#94A3B8] text-xs">
            Score: {summary.scorePercent}% • Accuracy (answered):{" "}
            {summary.accuracyPercent !== null ? `${summary.accuracyPercent}%` : "N/A"} • Time:{" "}
            {formatCountdown(summary.elapsedSeconds)}
          </Text>
          {persistedCount !== null && (
            <Text className="text-[#4EDEA3] text-[11px] mt-2">
              Synced {persistedCount} immutable Gen 2 attempt{persistedCount === 1 ? "" : "s"} to
              cloud storage
              {localOnlyCount > 0 ? ` (${localOnlyCount} saved locally only).` : "."}
            </Text>
          )}
          {localOnlyCount > 0 && (
            <View
              className="mt-3 bg-[#241A09] border border-[#D97706] rounded-xl p-3"
              accessibilityRole="alert"
            >
              <Text className="text-[#FDE68A] text-xs font-bold mb-0.5">
                Cloud Sync Warning
              </Text>
              <Text className="text-[#FEF3C7] text-[11px] leading-4">
                {localOnlyCount} attempt{localOnlyCount === 1 ? "" : "s"} could not be saved to
                Firestore and {localOnlyCount === 1 ? "is" : "are"} currently stored locally only.
              </Text>
            </View>
          )}
        </View>

        <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-4 mb-4">
          <Text className="text-[#94A3B8] text-[10px] font-bold uppercase tracking-wider mb-2">
            Question Counts
          </Text>
          <Text className="text-[#D8E4F2] text-xs leading-6">
            Answered: {summary.answeredCount} • Unanswered: {summary.unansweredCount} • Correct:{" "}
            {summary.correctCount} • Incorrect: {summary.incorrectCount} • Marked:{" "}
            {summary.markedCount}
          </Text>
          <Text className="text-[#94A3B8] text-[11px] mt-1">
            Avg time/answered:{" "}
            {summary.avgSecondsPerAnswered !== null ? `${summary.avgSecondsPerAnswered}s` : "N/A"}
          </Text>
        </View>

        <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-4 mb-4">
          <Text className="text-[#94A3B8] text-[10px] font-bold uppercase tracking-wider mb-2">
            Subject-Wise Breakdown
          </Text>
          {summary.bySubject.map((subj) => (
            <View
              key={subj.subjectId}
              className="flex-row justify-between py-2 border-b border-[#1F3144]"
            >
              <Text className="text-[#D8E4F2] text-xs flex-1 mr-2" numberOfLines={1}>
                {subj.subjectId.replace(/^subj_/, "").replace(/_/g, " ")}
              </Text>
              <Text className="text-[#94A3B8] text-xs">
                {subj.correct}/{subj.total} (
                {subj.accuracyPercent !== null ? `${subj.accuracyPercent}%` : "N/A"})
              </Text>
            </View>
          ))}
        </View>

        <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-4 mb-5">
          <Text className="text-[#C0C1FF] text-[10px] font-bold uppercase tracking-wider mb-1">
            Question Provenance
          </Text>
          <Text className="text-[#94A3B8] text-xs leading-5">
            Official PYQ: {summary.provenanceCounts.OFFICIAL_PYQ} • Human Verified:{" "}
            {summary.provenanceCounts.HUMAN_VERIFIED} • Review Required AI:{" "}
            {summary.provenanceCounts.REVIEW_REQUIRED_AI}
          </Text>
        </View>

        <View className="gap-2 mb-5">
          <PrimaryButton
            label={showReviewList ? "Hide Answer Review" : "Review Answers & Explanations"}
            variant="outline"
            onPress={() => setShowReviewList((v) => !v)}
          />
          <PrimaryButton
            label="View Progress & Intelligence →"
            variant="emerald"
            onPress={() => router.replace("/(tabs)/progress" as any)}
          />
          <PrimaryButton
            label="Start Another Mock Exam"
            variant="outline"
            onPress={() => {
              setExamState(null);
              setPersistedCount(null);
              setShowReviewList(false);
            }}
          />
        </View>

        {/* TD-MOCK-01: Post-submit answer-by-answer explanation review */}
        {showReviewList && (
          <View className="gap-3 mb-8">
            {examState.questions.map((q, idx) => {
              const sel = examState.answers[q.id];
              const isRight = sel === q.correctOptionIndex;
              const pLabel = deriveProvenanceLabel(q);
              return (
                <View
                  key={q.id}
                  className={`bg-[#16212B] rounded-2xl p-4 border ${
                    sel === undefined
                      ? "border-[#2A3F55]"
                      : isRight
                        ? "border-[#4EDEA3]/50"
                        : "border-[#FFB4AB]/50"
                  }`}
                >
                  <View className="flex-row items-center justify-between mb-1.5">
                    <Text className="text-[#89CEFF] text-[10px] font-bold uppercase">
                      Q{idx + 1} • {sel === undefined ? "Unanswered" : isRight ? "Correct" : "Incorrect"}
                    </Text>
                    <Pill label={pLabel.replace(/_/g, " ")} variant="info" size="sm" />
                  </View>
                  <Text className="text-[#D8E4F2] text-xs font-semibold leading-5 mb-2">
                    {q.questionText}
                  </Text>
                  <Text className="text-[#94A3B8] text-[11px] mb-1">
                    Your answer:{" "}
                    {sel === undefined
                      ? "None"
                      : `${String.fromCharCode(65 + sel)}. ${q.options[sel] ?? "Invalid"}`}
                  </Text>
                  <Text className="text-[#4EDEA3] text-[11px] font-semibold mb-2">
                    Correct: {String.fromCharCode(65 + q.correctOptionIndex)}.{" "}
                    {q.options[q.correctOptionIndex]}
                  </Text>
                  <Text className="text-[#BBCABF] text-[11px] leading-4">
                    Explanation: {q.explanation}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </AppScreen>
    );
  }

  // Phase 2: Active Timed Exam
  const currentQ = examState.questions[examState.currentIndex];
  const remainingSec = getRemainingSeconds(examState, tickNowMs || examState.startedAtMs);
  const warningLevel = getTimeWarningLevel(remainingSec);
  const selectedOpt = examState.answers[currentQ.id];
  const isMarked = examState.markedForReview.includes(currentQ.id);
  const provLabel = deriveProvenanceLabel(currentQ);

  return (
    <AppScreen scrollable edges={["top", "bottom"]}>
      {/* Top Bar with Drift-Free Countdown */}
      <View className="flex-row items-center justify-between mb-3">
        <Text className="text-[#D8E4F2] font-bold text-sm">
          Q {examState.currentIndex + 1} / {examState.questions.length}
        </Text>
        <View
          accessibilityRole="timer"
          accessibilityLabel={`Time remaining ${formatCountdown(remainingSec)}`}
          className={`px-3 py-1.5 rounded-full border ${
            warningLevel === "critical_1m" || warningLevel === "expired"
              ? "bg-[#93000A]/40 border-[#FFB4AB]"
              : warningLevel === "warning_5m"
                ? "bg-[#F59E0B]/20 border-[#FBBF24]"
                : "bg-[#16212B] border-[#4EDEA3]/50"
          }`}
        >
          <Text
            className={`text-xs font-bold font-mono ${
              warningLevel === "critical_1m" || warningLevel === "expired"
                ? "text-[#FFB4AB]"
                : warningLevel === "warning_5m"
                  ? "text-[#FBBF24]"
                  : "text-[#4EDEA3]"
            }`}
          >
            ⏱ {formatCountdown(remainingSec)}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => setShowPalette((v) => !v)}
          accessibilityRole="button"
          accessibilityLabel="Toggle question navigation palette"
          className="px-3 py-1.5 rounded-xl bg-[#202B36] border border-[#2A3F55]"
        >
          <Text className="text-[#89CEFF] text-xs font-bold">
            {showPalette ? "Hide Palette" : "Palette"}
          </Text>
        </TouchableOpacity>
      </View>

      {recoveredNotice && (
        <View className="bg-[#00A2E6]/20 border border-[#89CEFF]/40 rounded-xl p-2.5 mb-3">
          <Text className="text-[#89CEFF] text-xs">
            Interrupted mock session recovered from your device. Timer resumed accurately.
          </Text>
        </View>
      )}

      {warningLevel === "warning_5m" && (
        <View className="bg-[#F59E0B]/20 border border-[#FBBF24]/50 rounded-xl p-2.5 mb-3">
          <Text className="text-[#FDE68A] text-xs font-semibold">
            Less than 5 minutes remaining. Review marked questions.
          </Text>
        </View>
      )}

      {warningLevel === "critical_1m" && (
        <View className="bg-[#93000A]/30 border border-[#FFB4AB]/60 rounded-xl p-2.5 mb-3">
          <Text className="text-[#FFB4AB] text-xs font-bold">
            Final minute! Exam will auto-submit at 00:00.
          </Text>
        </View>
      )}

      {/* Question Navigation Palette */}
      {showPalette && (
        <View className="bg-[#121D27] border border-[#2A3F55] rounded-2xl p-3 mb-4">
          <Text className="text-[#94A3B8] text-[10px] font-bold uppercase mb-2">
            Palette (Green: Answered • Amber: Marked • Slate: Unanswered)
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View className="flex-row gap-2">
              {examState.questions.map((q, idx) => {
                const st = getQuestionStatus(examState, q.id);
                const bg =
                  st === "answered_marked"
                    ? "bg-[#F59E0B]/30 border-[#4EDEA3]"
                    : st === "answered"
                      ? "bg-[#10B981]/25 border-[#4EDEA3]"
                      : st === "marked"
                        ? "bg-[#F59E0B]/25 border-[#FBBF24]"
                        : "bg-[#16212B] border-[#2A3F55]";
                const currentRing = idx === examState.currentIndex ? "border-2" : "border";
                return (
                  <TouchableOpacity
                    key={q.id}
                    onPress={() => {
                      handleNavigateTo(idx);
                      setShowPalette(false);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={`Jump to question ${idx + 1}, status ${st}`}
                    className={`w-10 h-10 rounded-xl items-center justify-center ${bg} ${currentRing}`}
                  >
                    <Text className="text-[#D8E4F2] text-xs font-bold">{idx + 1}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          </ScrollView>
        </View>
      )}

      {/* Question Card */}
      <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-4 mb-4">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-[#89CEFF] text-[10px] font-bold uppercase">
            {currentQ.subjectId.replace(/^subj_/, "").replace(/_/g, " ")}
          </Text>
          <Pill
            label={provLabel.replace(/_/g, " ")}
            variant={provLabel === "OFFICIAL_PYQ" ? "info" : provLabel === "HUMAN_VERIFIED" ? "success" : "warning"}
            size="sm"
          />
        </View>

        {currentQ.scenarioText && (
          <Text className="text-[#BBCABF] text-xs leading-5 mb-2">
            {currentQ.scenarioText}
          </Text>
        )}

        <Text className="text-[#D8E4F2] text-sm font-semibold leading-6 mb-4">
          {currentQ.questionText}
        </Text>

        <View className="gap-2.5">
          {currentQ.options.map((opt, idx) => {
            const chosen = selectedOpt === idx;
            return (
              <TouchableOpacity
                key={idx}
                onPress={() =>
                  setExamState((prev) =>
                    prev ? selectMockAnswer(prev, currentQ.id, idx) : prev
                  )
                }
                accessibilityRole="radio"
                accessibilityState={{ checked: chosen }}
                accessibilityLabel={`Option ${String.fromCharCode(65 + idx)}: ${opt}`}
                className={`p-3.5 rounded-xl border ${
                  chosen
                    ? "bg-[#4EDEA3]/20 border-[#4EDEA3]"
                    : "bg-[#09141E] border-[#2A3F55]"
                }`}
              >
                <Text
                  className={`text-xs leading-5 ${
                    chosen ? "text-[#4EDEA3] font-semibold" : "text-[#D8E4F2]"
                  }`}
                >
                  {String.fromCharCode(65 + idx)}. {opt}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Mark for Review / Clear Answer */}
      <View className="flex-row gap-2 mb-4">
        <TouchableOpacity
          onPress={() =>
            setExamState((prev) =>
              prev ? toggleMockMarkForReview(prev, currentQ.id) : prev
            )
          }
          accessibilityRole="button"
          accessibilityState={{ selected: isMarked }}
          className={`flex-1 py-3 rounded-xl border items-center ${
            isMarked
              ? "bg-[#F59E0B]/25 border-[#FBBF24]"
              : "bg-[#16212B] border-[#2A3F55]"
          }`}
        >
          <Text
            className={`text-xs font-bold ${
              isMarked ? "text-[#FBBF24]" : "text-[#D8E4F2]"
            }`}
          >
            {isMarked ? "★ Marked for Review" : "Mark for Review"}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() =>
            setExamState((prev) =>
              prev ? clearMockAnswer(prev, currentQ.id) : prev
            )
          }
          disabled={selectedOpt === undefined}
          accessibilityRole="button"
          className={`flex-1 py-3 rounded-xl border items-center ${
            selectedOpt === undefined
              ? "bg-[#121D27] border-[#1F3144] opacity-50"
              : "bg-[#16212B] border-[#2A3F55]"
          }`}
        >
          <Text className="text-[#94A3B8] text-xs font-bold">Clear Answer</Text>
        </TouchableOpacity>
      </View>

      {/* Prev / Next Navigation */}
      <View className="flex-row gap-2 mb-4">
        <TouchableOpacity
          disabled={examState.currentIndex === 0}
          onPress={() => handleNavigateTo(examState.currentIndex - 1)}
          className={`flex-1 py-3.5 rounded-xl border items-center bg-[#202B36] border-[#2A3F55] ${
            examState.currentIndex === 0 ? "opacity-40" : ""
          }`}
        >
          <Text className="text-[#D8E4F2] text-xs font-bold">← Previous</Text>
        </TouchableOpacity>

        <TouchableOpacity
          disabled={examState.currentIndex >= examState.questions.length - 1}
          onPress={() => handleNavigateTo(examState.currentIndex + 1)}
          className={`flex-1 py-3.5 rounded-xl border items-center bg-[#202B36] border-[#2A3F55] ${
            examState.currentIndex >= examState.questions.length - 1 ? "opacity-40" : ""
          }`}
        >
          <Text className="text-[#D8E4F2] text-xs font-bold">Next →</Text>
        </TouchableOpacity>
      </View>

      <PrimaryButton
        label="Submit Mock Exam"
        variant="emerald"
        onPress={handleManualSubmit}
      />
    </AppScreen>
  );
}
