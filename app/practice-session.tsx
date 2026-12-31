import React, { useState, useRef, useEffect } from "react";
import { View, Text, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { practiceRepository } from "../data/practice/repository";
import { usePracticeStoreVersion } from "../hooks/usePracticeStoreVersion";
import { updateRetention, type RetentionState } from "../data/practice/retention";
import { computeElapsedSeconds, generateAttemptId } from "../data/practice/attemptUtils";
import { knowledgeRepository } from "../data/knowledge/repository";
import { useAuth } from "../context/AuthContext";
import type { PracticeQuestion, PracticeMode } from "../data/types/practice";
import { ConceptCheckCard } from "../components/practice/ConceptCheckCard";
import { McqCard } from "../components/practice/McqCard";
import { MnemonicRecallCard } from "../components/practice/MnemonicRecallCard";
import { CaseRecognitionCard } from "../components/practice/CaseRecognitionCard";
import { FeedbackBanner } from "../components/practice/FeedbackBanner";
import { TeachMeView } from "../components/learn/TeachMeView";
import { AppScreen } from "../components/ui/AppScreen";
import { ProgressBar } from "../components/ui/ProgressBar";
import { PrimaryButton } from "../components/ui/PrimaryButton";
import { BottomSheet } from "../components/ui/BottomSheet";
import { AuthRequiredState } from "../components/ui/AuthRequiredState";

export default function PracticeSessionScreen() {
  const { mode, topicId, conceptId, isReviewSession, isAdaptiveSession } = useLocalSearchParams<{
    mode?: string;
    topicId?: string;
    conceptId?: string;
    isReviewSession?: string;
    isAdaptiveSession?: string;
  }>();
  const router = useRouter();

  const { uid: userId } = useAuth();
  // Subscribe to cache & hydration updates before computing session questions
  usePracticeStoreVersion();
  const selectedMode = (mode as PracticeMode) || "MCQ";

  const isHydrationGatedMode = isReviewSession === "true" || isAdaptiveSession === "true";
  const hydrationState = userId ? practiceRepository.getHydrationState(userId) : null;

  // Query concept-anchored questions
  let sessionQuestions: PracticeQuestion[] = [];
  if (isAdaptiveSession === "true" && userId) {
    if (hydrationState?.status === "HYDRATED") {
      sessionQuestions = practiceRepository
        .selectAdaptiveSessionQuestions(userId, 10)
        .map((entry) => entry.question);
    }
  } else if (isReviewSession === "true" && userId) {
    if (hydrationState?.status === "HYDRATED") {
      const dueConcepts = practiceRepository.getDueForReview(userId);
      for (const concept of dueConcepts) {
        const questions = practiceRepository.getQuestionsForConcept(concept.conceptId);
        if (questions.length > 0) {
          sessionQuestions.push(questions[0]);
        }
      }
    }
  } else if (conceptId) {
    sessionQuestions = practiceRepository.getQuestionsForConcept(conceptId);
  } else if (topicId) {
    sessionQuestions = practiceRepository.getQuestionsForTopic(topicId, selectedMode);
  } else {
    sessionQuestions = practiceRepository.getQuestionsForMode(selectedMode);
  }

  const questionIds = sessionQuestions.map((q) => q.id);

  // Session tracking state
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [answered, setAnswered] = useState(false);
  const [isCorrect, setIsCorrect] = useState(false);
  const [score, setScore] = useState(0);
  const [showTutorModal, setShowTutorModal] = useState(false);
  const [incorrectQuestionIds, setIncorrectQuestionIds] = useState<string[]>([]);
  const [attemptedQuestions, setAttemptedQuestions] = useState(0);
  const [hasPersistenceFailure, setHasPersistenceFailure] = useState(false);

  // Immutable session start timestamp — captured once on mount
  const startedAt = useRef<string>(new Date().toISOString());
  // Per-question start timestamp for elapsed time tracking
  const questionStartMsRef = useRef<number>(0);
  // Idempotency guard: prevents double-submission on same question
  const [isSubmitting, setIsSubmitting] = useState(false);
  // Track which questions have already been submitted to prevent duplicate counter increments
  const submittedQuestionIds = useRef<Set<string>>(new Set());

  // Clear any stale result from a prior session before beginning
  useEffect(() => {
    practiceRepository.clearLatestSessionResult();
    questionStartMsRef.current = Date.now();
  }, []);

  if (!userId) return <AuthRequiredState title="Practice Session" showBack />;

  if (isHydrationGatedMode && (hydrationState?.status === "LOADING" || hydrationState?.status === "UNHYDRATED")) {
    return (
      <AppScreen edges={["top", "bottom"]}>
        <View
          className="flex-1 justify-center items-center px-4"
          accessibilityRole="progressbar"
          accessibilityLabel="Loading your practice history"
        >
          <ActivityIndicator size="large" color="#0F766E" />
          <Text className="text-slate-500 dark:text-slate-400 mt-4 text-sm font-sans text-center">
            Loading your mastery and review history...
          </Text>
        </View>
      </AppScreen>
    );
  }

  if (isHydrationGatedMode && hydrationState?.status === "ERROR") {
    return (
      <AppScreen edges={["top", "bottom"]}>
        <View className="flex-1 justify-center items-center px-4">
          <View className="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 p-6 rounded-2xl items-center w-full max-w-sm">
            <Text className="text-rose-700 dark:text-rose-400 font-bold text-lg mb-2 text-center font-sans">
              Data Unavailable
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-sm mb-6 text-center leading-5 font-sans">
              Could not load your practice history for this adaptive/review session. Please try again later.
            </Text>
            <View className="w-full">
              <PrimaryButton
                label="Return to Practice Hub"
                onPress={() => router.replace("/(tabs)/practice" as any)}
              />
            </View>
          </View>
        </View>
      </AppScreen>
    );
  }

  const currentQ = sessionQuestions[currentIndex];
  const topic = currentQ ? knowledgeRepository.getTopicById(currentQ.topicId) : undefined;
  const mnemonic = currentQ?.mnemonicId
    ? knowledgeRepository.getMnemonicById(currentQ.mnemonicId)
    : undefined;

  const handleSelectOption = (index: number) => {
    if (answered || !currentQ || isSubmitting) return;
    setSelectedIndex(index);
    // CRITICAL: We do NOT setAnswered(true) here. 
    // This maintains anti-cheating logic until confirmation.
  };

  const handleConfirmAnswer = async () => {
    if (selectedIndex === null || answered || !currentQ || isSubmitting) return;

    setIsSubmitting(true);
    setAnswered(true);
    
    const correct = selectedIndex === currentQ.correctOptionIndex;
    setIsCorrect(correct);

    if (correct) {
      setScore((s) => s + 1);
    }

    if (!submittedQuestionIds.current.has(currentQ.id)) {
      submittedQuestionIds.current.add(currentQ.id);
      setAttemptedQuestions((n) => n + 1);
      if (!correct) {
        setIncorrectQuestionIds((ids) => [...ids, currentQ.id]);
      }
    }

    const result = await practiceRepository.recordAttempt({
      id: generateAttemptId(),
      userId,
      questionId: currentQ.id,
      conceptId: currentQ.conceptId,
      topicId: currentQ.topicId,
      subjectId: currentQ.subjectId,
      mode: currentQ.mode,
      selectedOptionIndex: selectedIndex,
      correctOptionIndex: currentQ.correctOptionIndex,
      isCorrect: correct,
      timeSpentSeconds: computeElapsedSeconds(questionStartMsRef.current),
      attemptedAt: new Date().toISOString(),
    });

    if (result.persistenceError) {
      console.warn("Attempt history persistence failed, recorded locally:", result.persistenceError);
      setHasPersistenceFailure(true);
    }
  };

  const handleNextQuestion = () => {
    setSelectedIndex(null);
    setAnswered(false);
    setIsCorrect(false);
    setIsSubmitting(false);

    const isLastQuestion = currentIndex + 1 >= sessionQuestions.length;

    if (!isLastQuestion) {
      questionStartMsRef.current = Date.now();
      setCurrentIndex((i) => i + 1);
      return;
    }

    const finalCorrect = score;
    const finalAttempted = attemptedQuestions;
    const finalIncorrect = finalAttempted - finalCorrect;
    const finalPercent =
      sessionQuestions.length > 0
        ? Math.round((finalCorrect / sessionQuestions.length) * 100)
        : 0;

    const sessionResult = {
      mode: selectedMode,
      totalQuestions: sessionQuestions.length,
      attemptedQuestions: finalAttempted,
      correctAnswers: finalCorrect,
      incorrectAnswers: finalIncorrect,
      scorePercent: finalPercent,
      questionIds,
      incorrectQuestionIds,
      startedAt: startedAt.current,
      completedAt: new Date().toISOString(),
      persistenceStatus: hasPersistenceFailure
        ? ("PARTIAL_PERSISTENCE_FAILURE" as const)
        : ("ALL_ATTEMPTS_PERSISTED" as const),
    };

    practiceRepository.setLatestSessionResult(sessionResult);

    // Idempotent retention update for canonical Gen 2 practice completion.
    // Same-day `activityId` deduplication prevents duplicate daily progress or streak increments.
    if (finalAttempted > 0) {
      const activityScope =
        conceptId ||
        topicId ||
        (isAdaptiveSession === "true"
          ? "adaptive"
          : isReviewSession === "true"
          ? "spaced_review"
          : "general");
      const activityId = `practice_${selectedMode}_${String(activityScope).replace(/\//g, "-")}`;
      const metaRef = doc(db, "users", userId, "meta", "retention");
      void getDoc(metaRef)
        .then((metaSnap) => {
          const { next } = updateRetention(
            metaSnap.exists() ? (metaSnap.data() as Partial<RetentionState>) : null,
            { activityId, progressDelta: finalAttempted }
          );
          return setDoc(metaRef, next);
        })
        .catch((err) => {
          console.warn("Retention update skipped:", err);
        });
    }

    router.replace("/practice-results" as any);
  };

  if (!currentQ || sessionQuestions.length === 0) {
    return (
      <AppScreen edges={["top", "bottom"]}>
        <View className="flex-1 justify-center items-center px-4">
          <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 p-6 rounded-2xl items-center w-full max-w-sm">
            <Text className="text-3xl mb-2">🎯</Text>
            <Text className="text-navy dark:text-white font-bold text-lg mb-1 text-center">
              No Questions Available
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-sm mb-6 text-center leading-5">
              No concept-anchored questions found for this selection.
            </Text>
            <View className="w-full">
              <PrimaryButton
                label="Return to Practice Hub"
                onPress={() => router.replace("/(tabs)/practice" as any)}
              />
            </View>
          </View>
        </View>
      </AppScreen>
    );
  }

  const progressFraction = (currentIndex + 1) / sessionQuestions.length;
  const questionNumStr = String(currentIndex + 1).padStart(2, "0");
  const totalNumStr = String(sessionQuestions.length).padStart(2, "0");

  return (
    <AppScreen edges={["top", "bottom"]}>
      {/* Session Top Bar */}
      <View className="mb-4">
        <View className="flex-row items-center justify-between mb-2">
          <TouchableOpacity
            onPress={() => router.replace("/(tabs)/practice" as any)}
            activeOpacity={0.7}
            className="py-1 flex-row items-center min-h-[44px]"
            accessibilityRole="button"
            accessibilityLabel="Exit Practice Session"
          >
            <Text className="text-clinical-pine dark:text-teal-400 font-bold text-sm font-sans">← Exit</Text>
          </TouchableOpacity>

          <View className="flex-row items-center space-x-3">
            <Text className="text-slate-500 dark:text-slate-400 font-medium text-xs font-sans">
              Score: <Text className="text-navy dark:text-white font-bold font-sans">{score}</Text>
            </Text>
            <View className="bg-surface dark:bg-slate-800 px-2.5 py-1 rounded-md border border-border-subtle dark:border-slate-700/60">
              <Text className="text-navy dark:text-slate-300 font-semibold text-xs tracking-wider font-sans">
                {questionNumStr} / {totalNumStr}
              </Text>
            </View>
          </View>
        </View>

        {/* Progress Bar */}
        <ProgressBar progress={progressFraction} color="#0F766E" height={5} />
      </View>

      <ScrollView
        className="flex-1"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {/* Practice Question Cards */}
        {currentQ.mode === "CONCEPT_CHECK" && (
          <ConceptCheckCard
            question={currentQ}
            selectedIndex={selectedIndex}
            onSelectOption={handleSelectOption}
            isAnswered={answered}
            disabled={answered}
          />
        )}

        {currentQ.mode === "MCQ" && (
          <McqCard
            question={currentQ}
            selectedIndex={selectedIndex}
            onSelectOption={handleSelectOption}
            isAnswered={answered}
            disabled={answered}
          />
        )}

        {currentQ.mode === "MNEMONIC_RECALL" && (
          <MnemonicRecallCard
            question={currentQ}
            selectedIndex={selectedIndex}
            onSelectOption={handleSelectOption}
            isAnswered={answered}
            disabled={answered}
          />
        )}

        {currentQ.mode === "CASE_RECOGNITION" && (
          <CaseRecognitionCard
            question={currentQ}
            selectedIndex={selectedIndex}
            onSelectOption={handleSelectOption}
            isAnswered={answered}
            disabled={answered}
          />
        )}

        {/* Confirm Answer Button (Only show if selected but not yet confirmed) */}
        {selectedIndex !== null && !answered && (
          <View className="mt-2">
            <PrimaryButton
              label="Confirm Answer"
              variant="primary"
              onPress={handleConfirmAnswer}
              disabled={isSubmitting}
            />
          </View>
        )}

        {/* Instant Feedback Banner when answered */}
        {answered && (
          <View className="mt-4">
            <FeedbackBanner
              isCorrect={isCorrect}
              question={currentQ}
              mnemonic={mnemonic}
              onAskTutor={() => setShowTutorModal(true)}
            />

            {/* Next Action Button */}
            <View className="mt-4">
              <PrimaryButton
                label={
                  currentIndex + 1 < sessionQuestions.length
                    ? "Next Question →"
                    : "Finish Practice Session"
                }
                variant="primary"
                onPress={handleNextQuestion}
              />
            </View>
          </View>
        )}
      </ScrollView>

      {/* AI Tutor BottomSheet */}
      <BottomSheet
        visible={showTutorModal}
        onClose={() => setShowTutorModal(false)}
        title="AI Educational Explanation"
      >
        <ScrollView className="max-h-[500px]" showsVerticalScrollIndicator={false}>
          {topic ? (
            <TeachMeView
              topic={topic}
              concept={knowledgeRepository.getConceptById(currentQ.conceptId)}
            />
          ) : (
            <View className="p-4 rounded-xl bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700">
              <Text className="text-navy dark:text-white font-bold text-sm mb-1 font-sans">
                Topic Explanation Unavailable
              </Text>
              <Text className="text-slate-500 dark:text-slate-400 text-xs leading-5 font-sans">
                This question is not currently linked to a full study topic module (topic ID:{" "}
                {currentQ.topicId || "unassigned"}). Use the explanation above or explore related subjects in Learn.
              </Text>
            </View>
          )}
        </ScrollView>
      </BottomSheet>
    </AppScreen>
  );
}
