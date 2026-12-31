import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { useCallback, useEffect, useState } from "react";
import {
  Animated,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import ConfettiCannon from "react-native-confetti-cannon";
import { SafeAreaView } from "react-native-safe-area-context";
import { auth, db } from "../firebase";
import {
  fetchAskAIV2,
  type CompletionState,
  type ConflictMetadata,
  type EvidenceState,
} from "../utils/api/askaiV2";
import { parseValidatedQuizArray } from "../utils/api/quizParser";
import { updateRetention, type RetentionState } from "../data/practice/retention";

import StreakPopup from "../components/DailyTopics/StreakPopup";
import QuizView, { type QuizQuestion } from "../components/Shared/QuizView";

type NoticeState = {
  kind: "conflict" | "insufficient" | "refusal";
  title: string;
  message: string;
};

const DEFAULT_CONFLICT_NOTE =
  "Retrieved sources disagree on this topic. Check current official guidelines before applying this clinically.";

const buildAskNotices = (
  completionStatus: CompletionState,
  evidenceState?: EvidenceState,
  conflict?: ConflictMetadata
): NoticeState[] => {
  const notices: NoticeState[] = [];

  if (conflict?.potentialConflict) {
    notices.push({
      kind: "conflict",
      title: "Conflicting source guidance",
      message: conflict.conflictNote?.trim() || DEFAULT_CONFLICT_NOTE,
    });
  }

  if (completionStatus === "SAFETY_REFUSAL") {
    notices.push({
      kind: "refusal",
      title: "Request refused",
      message:
        "This response was withheld because required authorized evidence was unavailable.",
    });
  } else if (
    completionStatus === "INSUFFICIENT_EVIDENCE" ||
    evidenceState?.missingEvidence
  ) {
    notices.push({
      kind: "insufficient",
      title: "Limited evidence available",
      message:
        "This AI-generated summary lacks supporting textbook sources. Verify clinical details before relying on it.",
    });
  }

  return notices;
};

const noticeMeta = (kind: NoticeState["kind"]) => {
  if (kind === "conflict") {
    return {
      icon: "warning-outline" as const,
      color: "#FBBF24",
      containerClass:
        "bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/60",
      titleClass: "text-amber-900 dark:text-amber-300",
      bodyClass: "text-amber-800 dark:text-amber-100/90",
      liveRegion: "assertive" as const,
    };
  }
  if (kind === "refusal") {
    return {
      icon: "shield-outline" as const,
      color: "#F87171",
      containerClass:
        "bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/60",
      titleClass: "text-rose-900 dark:text-rose-300",
      bodyClass: "text-rose-800 dark:text-rose-200/90",
      liveRegion: "assertive" as const,
    };
  }
  return {
    icon: "alert-circle-outline" as const,
    color: "#F59E0B",
    containerClass:
      "bg-amber-50 dark:bg-amber-950/25 border-amber-300 dark:border-amber-500/50",
    titleClass: "text-amber-900 dark:text-amber-300",
    bodyClass: "text-amber-800 dark:text-amber-100/90",
    liveRegion: "polite" as const,
  };
};

const logError = (label: string, error: unknown) => {
  console.log(`❌ [${label}]`, error);
};

export default function DailyTopics() {
  const { topic: passedTopic } = useLocalSearchParams();
  const router = useRouter();
  const resolvedPassedTopic =
    typeof passedTopic === "string"
      ? passedTopic
      : Array.isArray(passedTopic)
      ? passedTopic[0] || ""
      : "";
  const topic = resolvedPassedTopic || "Injection Techniques";

  const [content, setContent] = useState("");
  const [topicError, setTopicError] = useState<string | null>(null);
  const [topicNotices, setTopicNotices] = useState<NoticeState[]>([]);
  const [loading, setLoading] = useState(true);
  const [quizLoading, setQuizLoading] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizNotice, setQuizNotice] = useState<NoticeState | null>(null);
  const [completed, setCompleted] = useState(false);
  const [completionError, setCompletionError] = useState<string | null>(null);
  const [showConfetti, setShowConfetti] = useState(false);
  const [streak, setStreak] = useState(0);
  const [streakEarned, setStreakEarned] = useState(false);
  const [showStreak, setShowStreak] = useState(false);

  const scaleAnim = useState(new Animated.Value(0))[0];
  const opacityAnim = useState(new Animated.Value(0))[0];

  const [gainedXP, setGainedXP] = useState(0);

  // QUIZ STATE
  const [quizMode, setQuizMode] = useState(false);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [step, setStep] = useState(1);
  const [unlockedStep, setUnlockedStep] = useState(1);

  const fetchTopic = useCallback(
    async (selectedTopic?: string) => {
      const activeTopic = (selectedTopic || topic).trim();
      setLoading(true);
      setTopicError(null);
      setTopicNotices([]);
      try {
        const result = await fetchAskAIV2(
          [{ role: "user", content: activeTopic }],
          "summary"
        );
        const notices = buildAskNotices(
          result.completionStatus,
          result.evidenceState,
          result.conflict
        );
        setTopicNotices(notices);

        if (result.completionStatus === "SAFETY_REFUSAL") {
          setContent("");
          setUnlockedStep(1);
          return;
        }

        const formatted = result.content
          .replace(/\*\*/g, "")
          .replace(/\n{2,}/g, "\n\n")
          .replace(/- /g, "\n- ")
          .trim();

        if (!formatted) {
          setContent("");
          setUnlockedStep(1);
          setTopicError("No summary was returned for this topic. Try loading it again.");
          return;
        }

        setContent(formatted);
        setUnlockedStep(2);
      } catch (error) {
        logError("fetchTopic error", error);
        setContent("");
        setTopicNotices([]);
        setUnlockedStep(1);
        setTopicError(
          "Could not load this topic right now. Check your connection and try again."
        );
      } finally {
        setLoading(false);
      }
    },
    [topic]
  );

  const generateQuiz = async () => {
    setQuizLoading(true);
    setQuizMode(true);
    setQuizError(null);
    setQuizNotice(null);
    try {
      const result = await fetchAskAIV2(
        [
          {
            role: "user",
            content: `Generate exactly 5 MCQ questions. Return ONLY valid JSON array. No text.\n[\n  {\n    "question": "",\n    "options": ["", "", "", ""],\n    "answer": ""\n  }\n]\nTopic: ${topic}`,
          },
        ],
        "quiz"
      );

      if (result.completionStatus === "SAFETY_REFUSAL") {
        setQuestions([]);
        setQuizNotice({
          kind: "refusal",
          title: "Quiz unavailable for this topic",
          message:
            "The service could not generate a quiz because required authorized evidence was unavailable.",
        });
        return;
      }

      if (result.completionStatus === "INSUFFICIENT_EVIDENCE") {
        setQuestions([]);
        setQuizNotice({
          kind: "insufficient",
          title: "Not enough evidence for a quiz",
          message:
            "There is not enough verified source material to generate reliable questions on this topic right now.",
        });
        return;
      }

      if (result.conflict?.potentialConflict) {
        setQuizNotice({
          kind: "conflict",
          title: "Conflicting source guidance",
          message: result.conflict.conflictNote?.trim() || DEFAULT_CONFLICT_NOTE,
        });
      }

      setQuestions(parseValidatedQuizArray(result.content));
    } catch (error) {
      logError("Quiz generation error", error);
      setQuestions([]);
      setQuizNotice(null);
      setQuizError(
        "Could not generate a quiz right now. Check your connection and try again."
      );
    } finally {
      setQuizLoading(false);
    }
  };

  const markComplete = async (score: number | null): Promise<boolean> => {
    setCompletionError(null);
    try {
      const user = auth.currentUser;
      if (user) {
        const metaRef = doc(db, "users", user.uid, "meta", "retention");
        const metaSnap = await getDoc(metaRef);
        const safeTopicId = topic.replace(/\//g, "-");
        const { next: nextMeta, streakIncremented } = updateRetention(
          metaSnap.exists() ? (metaSnap.data() as Partial<RetentionState>) : null,
          {
            activityId: safeTopicId,
            progressDelta: questions.length || 5,
          }
        );

        await setDoc(metaRef, nextMeta);

        if (streakIncremented) {
          setStreak(nextMeta.streak);
          setStreakEarned(true);
          setShowStreak(true);
        }
      }

      const earnedXP = score && score >= 4 ? 15 : score && score >= 2 ? 10 : 5;
      setGainedXP(earnedXP);

      Animated.parallel([
        Animated.spring(scaleAnim, { toValue: 1, friction: 5, useNativeDriver: true }),
        Animated.timing(opacityAnim, { toValue: 1, duration: 300, useNativeDriver: true }),
      ]).start();

      setTimeout(() => {
        setShowStreak(false);
        scaleAnim.setValue(0);
        opacityAnim.setValue(0);
      }, 3000);

      setCompleted(true);
      return true;
    } catch (error) {
      logError("markComplete error", error);
      setCompletionError(
        "Could not save completion right now. Please check your connection and try again."
      );
      return false;
    }
  };

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        void fetchTopic(resolvedPassedTopic || undefined);
      }
    });
    return () => {
      active = false;
    };
  }, [resolvedPassedTopic, fetchTopic]);

  const onQuizComplete = async (score: number) => {
    setFinalScore(score);
    setQuizMode(false);
    setUnlockedStep(3);
    setStep(3);
  };

  const renderNotice = (notice: NoticeState, key: string) => {
    const meta = noticeMeta(notice.kind);
    return (
      <View
        key={key}
        accessibilityRole="alert"
        accessibilityLiveRegion={meta.liveRegion}
        className={`mb-3 p-4 rounded-[16px] border ${meta.containerClass}`}
      >
        <View className="flex-row items-center gap-2 mb-1">
          <Ionicons
            name={meta.icon}
            size={18}
            color={meta.color}
            accessibilityElementsHidden
          />
          <Text className={`text-[13px] font-bold font-sans flex-1 ${meta.titleClass}`}>
            {notice.title}
          </Text>
        </View>
        <Text className={`text-[13px] leading-5 font-sans ${meta.bodyClass}`}>
          {notice.message}
        </Text>
      </View>
    );
  };

  return (
    <SafeAreaView className="flex-1 bg-warm-bg dark:bg-slate-900">
      <View className="flex-1 px-5 pt-4">
        <TouchableOpacity
          onPress={() => router.back()}
          className="mb-4 min-h-[44px] justify-center self-start"
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text className="text-clinical-pine dark:text-teal-400 font-semibold text-[15px] font-sans">
            ← Back
          </Text>
        </TouchableOpacity>

        <Text className="text-navy dark:text-white text-3xl font-bold tracking-tight mb-1 font-sans">
          Daily Topic
        </Text>
        <Text className="text-clinical-pine dark:text-teal-400 text-lg font-semibold mb-3 font-sans">
          {topic}
        </Text>

        <View className="flex-row my-3 gap-2">
          {[1, 2, 3].map((s) => (
            <View
              key={s}
              className={`flex-1 h-1.5 rounded-full ${
                step >= s ? "bg-clinical-pine dark:bg-teal-500" : ""
              }`}
              style={
                step < s
                  ? { backgroundColor: "rgba(255, 255, 255, 0.1)" }
                  : undefined
              }
            />
          ))}
        </View>

        <Text className="text-slate-500 dark:text-slate-400 text-[13px] font-medium mb-3 font-sans">
          Step {step} of 3
        </Text>

        {step === 1 && !quizMode ? (
          <>
            {loading ? (
              <View className="flex-1 mt-6 px-4">
                {[1, 2, 3].map((key) => (
                  <View
                    key={key}
                    className="mb-6 bg-surface dark:bg-slate-800 p-5 rounded-[20px] border border-border-subtle dark:border-slate-700"
                  >
                    <View className="h-5 bg-slate-200 dark:bg-slate-700 rounded-full w-2/3 mb-4" />
                    <View className="h-4 bg-slate-200 dark:bg-slate-700 rounded-full w-full mb-3" />
                    <View className="h-4 bg-slate-200 dark:bg-slate-700 rounded-full w-5/6 mb-3" />
                    <View className="h-4 bg-slate-200 dark:bg-slate-700 rounded-full w-full" />
                  </View>
                ))}
              </View>
            ) : (
              <ScrollView
                className="flex-1"
                contentContainerStyle={{ paddingBottom: 60 }}
                showsVerticalScrollIndicator={false}
              >
                {topicNotices.map((notice, index) =>
                  renderNotice(notice, `${notice.kind}-${index}`)
                )}

                {topicError ? (
                  <View
                    accessibilityRole="alert"
                    accessibilityLiveRegion="assertive"
                    className="bg-rose-50 dark:bg-rose-950/30 p-5 rounded-[20px] border border-rose-300 dark:border-rose-500/60"
                  >
                    <View className="flex-row items-center gap-2 mb-1.5">
                      <Ionicons
                        name="alert-circle-outline"
                        size={18}
                        color="#F87171"
                        accessibilityElementsHidden
                      />
                      <Text className="text-rose-900 dark:text-rose-300 text-[14px] font-bold font-sans">
                        Topic could not be loaded
                      </Text>
                    </View>
                    <Text className="text-rose-800 dark:text-rose-200/90 text-[14px] leading-5 font-sans">
                      {topicError}
                    </Text>
                  </View>
                ) : content ? (
                  <View className="bg-surface dark:bg-slate-800 p-5 rounded-[20px] border border-border-subtle dark:border-slate-700">
                    <Text className="text-navy dark:text-slate-200 text-[15px] leading-6 tracking-wide font-sans">
                      {content}
                    </Text>
                  </View>
                ) : null}
              </ScrollView>
            )}

            {topicError || (!loading && !content) ? (
              <TouchableOpacity
                onPress={() => fetchTopic(topic)}
                accessibilityRole="button"
                accessibilityLabel="Retry loading topic"
                className="mt-4 min-h-[48px] p-4 bg-rose-50 dark:bg-rose-950/20 rounded-[20px] items-center justify-center border border-rose-300 dark:border-rose-900/50"
              >
                <Text className="text-rose-800 dark:text-rose-300 font-bold font-sans">
                  Retry Loading Topic
                </Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                disabled={unlockedStep < 2}
                onPress={() => {
                  if (unlockedStep >= 2) {
                    setStep(2);
                    generateQuiz();
                  }
                }}
                accessibilityRole="button"
                accessibilityState={{ disabled: unlockedStep < 2 }}
                className={`p-4 min-h-[48px] rounded-[20px] mt-4 items-center justify-center ${
                  unlockedStep >= 2
                    ? "bg-clinical-pine dark:bg-teal-600"
                    : "bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 opacity-50"
                }`}
                style={
                  unlockedStep >= 2
                    ? {
                        elevation: 5,
                        shadowColor: "#3b82f6",
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.3,
                        shadowRadius: 4,
                      }
                    : undefined
                }
              >
                <Text className="text-white dark:text-slate-100 font-bold tracking-wide font-sans">
                  Start AI Quiz →
                </Text>
              </TouchableOpacity>
            )}
          </>
        ) : step === 2 ? (
          quizError ? (
            <View className="flex-1 justify-center items-center mt-10">
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                className="w-full p-5 rounded-[20px] bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/60 mb-5"
              >
                <View className="flex-row items-center gap-2 mb-1.5">
                  <Ionicons
                    name="alert-circle-outline"
                    size={18}
                    color="#F87171"
                    accessibilityElementsHidden
                  />
                  <Text className="text-rose-900 dark:text-rose-300 text-[14px] font-bold font-sans">
                    Quiz could not be generated
                  </Text>
                </View>
                <Text className="text-rose-800 dark:text-rose-200/90 text-[14px] leading-5 font-sans">
                  {quizError}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => generateQuiz()}
                accessibilityRole="button"
                accessibilityLabel="Retry generating quiz"
                className="w-full min-h-[48px] p-4 bg-rose-50 dark:bg-rose-950/20 rounded-[20px] items-center justify-center border border-rose-300 dark:border-rose-900/50"
              >
                <Text className="text-rose-800 dark:text-rose-300 font-bold font-sans">
                  Retry Generating Quiz
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setQuizMode(false);
                  setStep(1);
                }}
                accessibilityRole="button"
                className="mt-3 min-h-[44px] px-4 justify-center"
              >
                <Text className="text-clinical-pine dark:text-teal-400 font-semibold font-sans">
                  ← Back to Topic Summary
                </Text>
              </TouchableOpacity>
            </View>
          ) : quizNotice && questions.length === 0 && !quizLoading ? (
            <View className="flex-1 justify-center items-center mt-10">
              <View className="w-full">{renderNotice(quizNotice, "quiz-notice")}</View>
              <TouchableOpacity
                onPress={() => generateQuiz()}
                accessibilityRole="button"
                accessibilityLabel="Retry generating quiz"
                className="w-full mt-2 min-h-[48px] p-4 bg-surface dark:bg-slate-800 rounded-[20px] items-center justify-center border border-border-subtle dark:border-slate-700"
              >
                <Text className="text-navy dark:text-slate-100 font-bold font-sans">
                  Retry Generating Quiz
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setQuizMode(false);
                  setStep(1);
                }}
                accessibilityRole="button"
                className="mt-3 min-h-[44px] px-4 justify-center"
              >
                <Text className="text-clinical-pine dark:text-teal-400 font-semibold font-sans">
                  ← Back to Topic Summary
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View className="flex-1">
              {quizNotice ? renderNotice(quizNotice, "quiz-conflict-banner") : null}
              <QuizView
                questions={questions}
                loading={quizLoading}
                onRetry={() => generateQuiz()}
                onExit={() => {
                  setQuizMode(false);
                  setStep(1);
                }}
                onComplete={onQuizComplete}
              />
            </View>
          )
        ) : null}

        {step === 3 && finalScore !== null && (
          <View className="items-center mt-10">
            <Text className="text-navy dark:text-white text-xl font-bold mb-2 font-sans">
              {finalScore >= 4
                ? "Excellent Work!"
                : finalScore >= 2
                ? "Good job!"
                : "Keep practicing!"}
            </Text>
            <Text className="text-clinical-pine dark:text-teal-400 text-lg font-semibold font-sans">
              Score: {finalScore}/{questions.length}
            </Text>
          </View>
        )}

        {completionError && (
          <View
            className="mt-4 p-4 bg-rose-50 dark:bg-rose-950/20 rounded-2xl border border-rose-300 dark:border-rose-900/50"
            accessibilityRole="alert"
            accessibilityLiveRegion="assertive"
          >
            <View className="flex-row items-center justify-center gap-2">
              <Ionicons
                name="alert-circle-outline"
                size={16}
                color="#F87171"
                accessibilityElementsHidden
              />
              <Text className="text-rose-800 dark:text-rose-300 text-xs font-semibold text-center font-sans flex-shrink">
                {completionError}
              </Text>
            </View>
          </View>
        )}

        {step === 3 && !completed && (
          <TouchableOpacity
            disabled={unlockedStep < 3}
            onPress={async () => {
              if (unlockedStep >= 3) {
                const ok = await markComplete(finalScore);
                if (ok) {
                  setShowConfetti(true);
                  setTimeout(() => setShowConfetti(false), 4000);
                }
              }
            }}
            accessibilityRole="button"
            accessibilityState={{ disabled: unlockedStep < 3 }}
            className={`p-4 min-h-[48px] rounded-[20px] mt-8 items-center justify-center ${
              unlockedStep >= 3
                ? "bg-clinical-pine dark:bg-teal-600"
                : "bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 opacity-50"
            }`}
            style={
              unlockedStep >= 3
                ? {
                    elevation: 5,
                    shadowColor: "#3b82f6",
                    shadowOffset: { width: 0, height: 4 },
                    shadowOpacity: 0.3,
                    shadowRadius: 4,
                  }
                : undefined
            }
          >
            <Text className="text-white dark:text-slate-100 font-bold tracking-wide font-sans">
              Mark as Completed
            </Text>
          </TouchableOpacity>
        )}

        {completed && (
          <View className="mt-6 items-center">
            <Text className="text-emerald-600 dark:text-emerald-400 text-center text-lg font-bold font-sans">
              {streakEarned ? "Topic Completed! +1 Streak" : "Topic Completed!"}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-center text-xs mt-1 font-sans">
              Your streak and daily progress are saved. Session bonus XP is display-only for now.
            </Text>
          </View>
        )}

        {Object.keys(unlockedStep < 3 && step === 3 ? { a: 1 } : {}).map(() => (
          <Text
            key="1"
            className="text-slate-500 dark:text-slate-400 text-center mt-3 text-sm font-sans"
          >
            Complete quiz to unlock
          </Text>
        ))}
      </View>

      {showConfetti && (
        <ConfettiCannon count={120} origin={{ x: 200, y: 0 }} fadeOut={true} />
      )}
      {showStreak && (
        <StreakPopup
          streak={streak}
          gainedXP={gainedXP}
          scaleAnim={scaleAnim}
          opacityAnim={opacityAnim}
        />
      )}
    </SafeAreaView>
  );
}
