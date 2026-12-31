import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { getAuth } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Text, TouchableOpacity, View } from "react-native";
import ConfettiCannon from "react-native-confetti-cannon";
import { SafeAreaView } from "react-native-safe-area-context";
import { buildLegacyMistakeDoc, generateMistakeId } from "../utils/hash";
import { fetchAskAIV2 } from "../utils/api/askaiV2";
import { parseValidatedQuizArray } from "../utils/api/quizParser";
import { updateRetention, type RetentionState } from "../data/practice/retention";

import QuizView, { QuizQuestion } from "../components/Shared/QuizView";
import { db } from "../firebase";
import { useIntelligenceContext } from "../context/IntelligenceContext";
import {
  getManifest,
  getQuestionsForTopic,
  isQuizReadyPyq,
  loadAllPyq,
} from "../data/pyq/repository";
import type { PyqRecord } from "../data/pyq/types";

type TopicParam = { id?: string; name: string };

type NoticeState = {
  kind: "conflict" | "insufficient" | "refusal";
  title: string;
  message: string;
};

const DEFAULT_CONFLICT_NOTE =
  "Retrieved sources disagree on this topic. Check current official guidelines before applying this clinically.";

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

const toQuizQuestion = (q: PyqRecord): QuizQuestion => ({
  question: q.question,
  options: q.options,
  answer: q.answer,
  explanation: q.explanation,
  year: q.year ?? undefined,
  topic: q.topic,
});

const shuffleArray = <T,>(array: T[]) => {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};

export default function QuizScreen() {
  const { topic, type, mode } = useLocalSearchParams();
  const topicParam =
    typeof topic === "string" ? topic : Array.isArray(topic) ? topic[0] || "" : "";
  const typeParam =
    typeof type === "string" ? type : Array.isArray(type) ? type[0] || "" : "";
  const modeParam =
    typeof mode === "string" ? mode : Array.isArray(mode) ? mode[0] || "" : "";

  let parsedTopic: TopicParam = { name: topicParam, id: topicParam };
  if (typeParam !== "pyq" && topicParam) {
    try {
      parsedTopic = JSON.parse(topicParam) as TopicParam;
    } catch {}
  }

  const safeTopicId = String(parsedTopic.id || parsedTopic.name).replace(/\//g, "-");
  const router = useRouter();

  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [loading, setLoading] = useState(typeParam === "pyq");
  const [score, setScore] = useState(0);
  const [showResult, setShowResult] = useState(false);
  const [hasStarted, setHasStarted] = useState(typeParam === "pyq");
  const [quizError, setQuizError] = useState<string | null>(null);
  const [quizNotice, setQuizNotice] = useState<NoticeState | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [pyqRecords, setPyqRecords] = useState<PyqRecord[]>([]);
  const [pyqTotal, setPyqTotal] = useState(0);
  const [pyqLoaded, setPyqLoaded] = useState(false);

  const { data: intelligenceData, refresh: refreshIntelligence } = useIntelligenceContext();
  const weakestTopic = intelligenceData.weakestTopic;

  useEffect(() => {
    const loadPyq = async () => {
      if (typeParam !== "pyq") return;
      try {
        const [manifest, data] = await Promise.all([getManifest(), loadAllPyq()]);
        setPyqTotal(manifest.total);
        setPyqRecords(data);
      } catch (err) {
        console.log("PYQ load error:", err);
      } finally {
        setPyqLoaded(true);
      }
    };
    loadPyq();
  }, [typeParam]);

  const handleStartQuiz = useCallback(async () => {
    setHasStarted(true);
    setQuizError(null);
    setQuizNotice(null);

    const startMs = Date.now();
    let spinnerShown = false;
    const spinnerTimeout = setTimeout(() => {
      spinnerShown = true;
      setLoading(true);
    }, 200);

    const finishLoading = () => {
      clearTimeout(spinnerTimeout);
      if (spinnerShown) {
        const elapsed = Date.now() - startMs - 200;
        setTimeout(() => setLoading(false), Math.max(0, 250 - elapsed));
      } else {
        setLoading(false);
      }
    };

    try {
      const user = getAuth().currentUser;
      if (user) {
        await setDoc(
          doc(db, "users", user.uid, "topicProgress", safeTopicId),
          { status: "attempted", updatedAt: serverTimestamp() },
          { merge: true }
        );
      }
    } catch (err) {
      console.log("Progress error:", err);
    }

    if (typeParam === "mistake") {
      try {
        const user = getAuth().currentUser;
        if (!user) throw new Error("Auth missing");

        const q = query(
          collection(db, "users", user.uid, "mistakeBank"),
          where("mastered", "==", false),
          limit(15)
        );
        const snap = await getDocs(q);
        const mistakeQs: QuizQuestion[] = [];
        snap.forEach((docSnap) => {
          mistakeQs.push(docSnap.data() as QuizQuestion);
        });
        setQuestions(mistakeQs);
      } catch (err) {
        console.log("Mistake fetch error:", err);
        setQuestions([]);
        setQuizError("Could not load your mistake bank. Check your connection and try again.");
      } finally {
        finishLoading();
      }
      return;
    }

    if (typeParam === "pyq") {
      const source = pyqRecords.filter(isQuizReadyPyq);
      const tokenRaw = modeParam === "revision" && weakestTopic ? weakestTopic : topicParam;
      const pool = getQuestionsForTopic(source, tokenRaw);

      if (pool.length > 0) {
        setQuestions(shuffleArray(pool).slice(0, 10).map(toQuizQuestion));
        finishLoading();
        return;
      }
    }

    try {
      const prompt = `Generate 5 MCQ questions for ${parsedTopic.name} for nursing exam. Return ONLY JSON array.\n[\n  {\n    "question": "",\n    "options": ["", "", "", ""],\n    "answer": ""\n  }\n]\nTopic: ${parsedTopic.name}`;
      const result = await fetchAskAIV2([{ role: "user", content: prompt }], "quiz");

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
    } catch (err) {
      console.log("Quiz error:", err);
      setQuestions([]);
      setQuizError(
        "Could not generate a quiz right now. Check your connection and try again."
      );
    } finally {
      finishLoading();
    }
  }, [parsedTopic.name, pyqRecords, modeParam, weakestTopic, topicParam, typeParam, safeTopicId]);

  const pyqProcessed = useRef(false);
  useEffect(() => {
    if (typeParam === "pyq" && pyqLoaded && !pyqProcessed.current) {
      pyqProcessed.current = true;
      handleStartQuiz();
    }
  }, [typeParam, pyqLoaded, handleStartQuiz]);

  const fallbackTopic = useMemo(
    () => (parsedTopic.name || topicParam).trim(),
    [parsedTopic.name, topicParam]
  );

  const topicPyqCount = useMemo(() => {
    if (typeParam !== "pyq" || pyqRecords.length === 0) return 0;
    const source = pyqRecords.filter(isQuizReadyPyq);
    const tokenRaw = modeParam === "revision" && weakestTopic ? weakestTopic : topicParam;
    return getQuestionsForTopic(source, tokenRaw).length;
  }, [typeParam, pyqRecords, modeParam, weakestTopic, topicParam]);

  const saveResult = async (
    finalScore: number,
    weakTopics: Record<string, number> = {},
    strongTopics: Record<string, number> = {},
    mistakes: QuizQuestion[] = [],
    clearedMistakes: QuizQuestion[] = []
  ) => {
    try {
      const auth = getAuth();
      const user = auth.currentUser;
      if (!user) return;

      const batch = writeBatch(db);

      const resultRef = doc(collection(db, "users", user.uid, "quizResults"));
      batch.set(resultRef, {
        topic: fallbackTopic,
        score: finalScore,
        total: questions.length,
        correctAnswers: finalScore,
        totalQuestions: questions.length,
        weakTopics,
        strongTopics,
        createdAt: serverTimestamp(),
        lastAttemptAt: serverTimestamp(),
      });

      const progressRef = doc(db, "users", user.uid, "topicProgress", safeTopicId);
      batch.set(
        progressRef,
        {
          status: "completed",
          lastScore: finalScore,
          attempts: increment(1),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      const metaRef = doc(db, "users", user.uid, "meta", "retention");
      const metaSnap = await getDoc(metaRef);
      const { next: nextMeta } = updateRetention(
        metaSnap.exists() ? (metaSnap.data() as Partial<RetentionState>) : null,
        {
          activityId: safeTopicId,
          progressDelta: questions.length,
        }
      );

      batch.set(metaRef, nextMeta);

      if (mistakes && mistakes.length > 0) {
        const mistakeEntries = await Promise.all(
          mistakes.map(async (m) => {
            const mId = generateMistakeId(m.topic || fallbackTopic, m.question);
            const mRef = doc(db, "users", user.uid, "mistakeBank", mId);
            const existingSnap = await getDoc(mRef);
            return { m, mRef, isExisting: existingSnap.exists() };
          })
        );

        mistakeEntries.forEach(({ m, mRef, isExisting }) => {
          batch.set(
            mRef,
            buildLegacyMistakeDoc(
              {
                question: m.question,
                options: m.options,
                answer: m.answer,
                explanation: m.explanation,
                year: m.year,
                sourceType: typeParam,
                subject: parsedTopic.name || "General",
                topic: m.topic || fallbackTopic,
                mistakeCountIncrement: increment(1),
                serverTimestampValue: serverTimestamp(),
              },
              isExisting
            ),
            { merge: true }
          );
        });
      }

      if (clearedMistakes && clearedMistakes.length > 0 && typeParam === "mistake") {
        clearedMistakes.forEach((m) => {
          const mId = generateMistakeId(m.topic || fallbackTopic, m.question);
          const mRef = doc(db, "users", user.uid, "mistakeBank", mId);
          batch.set(
            mRef,
            {
              mastered: true,
              lastCorrectedAt: serverTimestamp(),
            },
            { merge: true }
          );
        });
      }

      await batch.commit();
      setSaveError(null);
      refreshIntelligence();
    } catch (err) {
      console.log("Save error:", err);
      setSaveError("Your score is shown below, but saving progress failed. Check your connection.");
    }
  };

  const onQuizComplete = (
    finalScore: number,
    weakTopics?: Record<string, number>,
    strongTopics?: Record<string, number>,
    mistakes?: QuizQuestion[],
    clearedMistakes?: QuizQuestion[]
  ) => {
    setScore(finalScore);
    setShowResult(true);
    saveResult(finalScore, weakTopics || {}, strongTopics || {}, mistakes || [], clearedMistakes || []);
  };

  const renderNotice = (notice: NoticeState) => {
    const meta = noticeMeta(notice.kind);
    return (
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion={meta.liveRegion}
        className={`w-full mb-3 p-4 rounded-[16px] border ${meta.containerClass}`}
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
      <View className="flex-1 p-5 pt-3">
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
        <Text className="text-navy dark:text-white text-3xl font-bold tracking-tight mb-2 mt-4 font-sans">
          Quiz
        </Text>
        <Text className="text-clinical-pine dark:text-teal-400 text-xl font-bold tracking-wide mb-6 font-sans">
          {parsedTopic.name}
        </Text>

        {!hasStarted ? (
          <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-[20px] p-5 mb-6">
            <Text className="text-slate-500 dark:text-slate-400 text-sm font-medium mb-1 font-sans">
              Topic
            </Text>
            <Text className="text-navy dark:text-white text-lg font-bold mb-4 font-sans">
              {parsedTopic.name}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-sm font-medium mb-1 font-sans">
              Details
            </Text>
            <Text className="text-navy dark:text-slate-200 text-[15px] font-medium mb-6 font-sans">
              10 questions • {modeParam === "revision" ? "Based on weak areas" : "Real Exam Questions"}
            </Text>
            {typeParam === "pyq" ? (
              pyqTotal === 0 ? (
                <Text className="text-slate-500 dark:text-slate-400 text-xs mb-4 font-sans">
                  Loading PYQs...
                </Text>
              ) : topicPyqCount > 0 ? (
                <Text className="text-slate-500 dark:text-slate-400 text-xs mb-4 font-sans">
                  Available for this topic: {topicPyqCount} PYQs
                </Text>
              ) : (
                <Text className="text-amber-600 dark:text-amber-400 text-xs mb-4 font-sans">
                  No verified PYQs available. AI will attempt to generate a custom quiz.
                </Text>
              )
            ) : null}
            <TouchableOpacity
              onPress={handleStartQuiz}
              accessibilityRole="button"
              className="bg-emerald-600 dark:bg-emerald-500 min-h-[48px] p-4 rounded-[20px] items-center justify-center"
            >
              <Text className="text-white font-bold tracking-wide text-[16px] font-sans">
                Start Assessment
              </Text>
            </TouchableOpacity>
          </View>
        ) : loading ? (
          <View className="flex-1 justify-center items-center">
            <ActivityIndicator size="large" color="#0d9488" />
            <Text className="text-slate-500 dark:text-slate-400 mt-4 text-[15px] font-medium font-sans">
              {typeParam === "pyq" ? "Loading PYQs..." : "Generating questions with AI..."}
            </Text>
          </View>
        ) : showResult ? (
          <View className="items-center mt-10 p-8 bg-surface dark:bg-slate-800 rounded-[30px] border border-border-subtle dark:border-slate-700">
            <Text className="text-navy dark:text-white text-[28px] font-black tracking-tight mb-2 font-sans">
              {questions.length > 0 && score / questions.length >= 0.7
                ? "Excellent!"
                : questions.length > 0 && score / questions.length >= 0.4
                ? "Good Try!"
                : "Keep Learning!"}
            </Text>
            <View className="items-center justify-center bg-slate-100 dark:bg-slate-900/80 w-32 h-32 rounded-full mt-4 border-4 border-clinical-pine/30 dark:border-teal-500/50 mb-4">
              <Text className="text-clinical-pine dark:text-teal-400 text-3xl font-black font-sans">
                {score}
                <Text className="text-xl text-clinical-pine/60 dark:text-teal-500/80 font-sans">
                  /{questions.length}
                </Text>
              </Text>
            </View>
            {saveError ? (
              <View
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
                className="w-full mt-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/60"
              >
                <Text className="text-rose-800 dark:text-rose-200 text-xs text-center font-sans">
                  {saveError}
                </Text>
              </View>
            ) : null}
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              className="bg-clinical-pine dark:bg-teal-600 px-10 py-4 min-h-[48px] rounded-full mt-6 justify-center"
            >
              <Text className="text-white font-bold text-[16px] tracking-wide font-sans">
                Continue Journey
              </Text>
            </TouchableOpacity>
          </View>
        ) : quizError ? (
          <View className="flex-1 justify-center items-center mt-10">
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              className="w-full p-5 rounded-[20px] bg-rose-50 dark:bg-rose-950/30 border border-rose-300 dark:border-rose-500/60"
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
              onPress={() => handleStartQuiz()}
              accessibilityRole="button"
              accessibilityLabel="Retry quiz generation"
              className="mt-6 w-full min-h-[48px] p-4 bg-rose-50 dark:bg-rose-950/20 rounded-[20px] items-center justify-center border border-rose-300 dark:border-rose-900/50"
            >
              <Text className="text-rose-800 dark:text-rose-300 font-bold font-sans">
                Retry Generation
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              className="mt-4 min-h-[44px] p-3 justify-center"
            >
              <Text className="text-clinical-pine dark:text-teal-400 font-semibold font-sans">
                ← Go Back
              </Text>
            </TouchableOpacity>
          </View>
        ) : quizNotice && questions.length === 0 ? (
          <View className="flex-1 justify-center items-center mt-10">
            {renderNotice(quizNotice)}
            <TouchableOpacity
              onPress={() => handleStartQuiz()}
              accessibilityRole="button"
              accessibilityLabel="Retry quiz generation"
              className="mt-2 w-full min-h-[48px] p-4 bg-surface dark:bg-slate-800 rounded-[20px] items-center justify-center border border-border-subtle dark:border-slate-700"
            >
              <Text className="text-navy dark:text-slate-100 font-bold font-sans">
                Retry Generation
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              className="mt-4 min-h-[44px] p-3 justify-center"
            >
              <Text className="text-clinical-pine dark:text-teal-400 font-semibold font-sans">
                ← Go Back
              </Text>
            </TouchableOpacity>
          </View>
        ) : questions.length === 0 && typeParam === "pyq" ? (
          <View className="flex-1 justify-center items-center mt-10">
            <Text className="text-navy dark:text-slate-300 text-center mt-5 font-sans">
              No verified PYQs available for this topic yet
            </Text>
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              className="mt-6 min-h-[44px] p-3 justify-center"
            >
              <Text className="text-clinical-pine dark:text-teal-400 font-semibold font-sans">
                ← Go Back
              </Text>
            </TouchableOpacity>
          </View>
        ) : questions.length === 0 && typeParam === "mistake" ? (
          <View className="flex-1 justify-center items-center mt-10">
            <Text className="text-navy dark:text-white text-2xl font-bold mb-2 font-sans">
              Your mistake bank is clear
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-center px-4 font-sans">
              Start a new quiz to keep practicing your weak areas.
            </Text>
            <TouchableOpacity
              onPress={() => router.back()}
              accessibilityRole="button"
              className="mt-8 min-h-[48px] p-4 bg-clinical-pine dark:bg-teal-600 rounded-[20px] justify-center"
            >
              <Text className="text-white font-bold tracking-wide font-sans">
                Return to Dashboard
              </Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View className="flex-1">
            {quizNotice ? renderNotice(quizNotice) : null}
            <QuizView
              questions={questions}
              loading={loading}
              onRetry={() => handleStartQuiz()}
              onExit={() => router.back()}
              onComplete={onQuizComplete}
              type={typeParam}
            />
          </View>
        )}
      </View>
      {showResult && questions.length > 0 && score / questions.length >= 0.7 && (
        <ConfettiCannon
          count={150}
          origin={{ x: 200, y: -20 }}
          fadeOut={true}
          fallSpeed={3000}
          colors={["#818cf8", "#34d399", "#fbbf24", "#f472b6", "#38bdf8"]}
        />
      )}
    </SafeAreaView>
  );
}
