import React, { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import * as Haptics from "expo-haptics";

export interface QuizQuestion {
  question: string;
  options: string[];
  answer: string;
  year?: string | number;
  explanation?: string;
  topic?: string;
}

interface QuizProps {
  questions: QuizQuestion[];
  loading: boolean;
  onExit: () => void;
  onRetry?: () => void;
  onComplete: (score: number, weakTopics?: Record<string, number>, strongTopics?: Record<string, number>, mistakes?: QuizQuestion[], clearedMistakes?: QuizQuestion[]) => void;
  type?: string | string[];
}

export default function QuizView({ questions, loading, onExit, onRetry, onComplete, type }: QuizProps) {
  const [current, setCurrent] = useState(0);
  const [selected, setSelected] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [score, setScore] = useState(0);
  const [weakTopics, setWeakTopics] = useState<Record<string, number>>({});
  const [strongTopics, setStrongTopics] = useState<Record<string, number>>({});
  const [mistakes, setMistakes] = useState<QuizQuestion[]>([]);
  const [clearedMistakes, setClearedMistakes] = useState<QuizQuestion[]>([]);

  if (loading) return <ActivityIndicator size="large" color="#4EDEA3" style={styles.loader} />;
  if (!questions || questions.length === 0) {
    return (
      <View style={styles.errorCard} accessibilityRole="alert">
        <Text style={styles.failedTitle}>Unable to load quiz</Text>
        <Text style={styles.failedText}>
          No questions are available right now. Please try again or return to quiz modes.
        </Text>
        {onRetry && (
          <TouchableOpacity
            onPress={onRetry}
            style={styles.retryButton}
            accessibilityRole="button"
            accessibilityLabel="Retry loading quiz"
          >
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          onPress={onExit}
          style={styles.exitButton}
          accessibilityRole="button"
          accessibilityLabel="Exit quiz modes"
        >
          <Text style={styles.exitText}>← Exit Quiz Modes</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleConfirmOrNext = () => {
    if (!confirmed) {
      if (!selected) return;
      setConfirmed(true);
      return;
    }

    const isCorrect = selected === questions[current].answer;
    const newScore = isCorrect ? score + 1 : score;
    const currentTopic = questions[current].topic || "General";

    const newWeakTopics = { ...weakTopics };
    const newStrongTopics = { ...strongTopics };

    if (isCorrect) newStrongTopics[currentTopic] = (newStrongTopics[currentTopic] || 0) + 1;
    else newWeakTopics[currentTopic] = (newWeakTopics[currentTopic] || 0) + 1;

    setWeakTopics(newWeakTopics);
    setStrongTopics(newStrongTopics);

    if (isCorrect) {
      setScore(newScore);
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      } catch {
        // Ignore haptics errors on unsupported devices/simulators
      }
    } else {
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      } catch {
        // Ignore haptics errors on unsupported devices/simulators
      }
    }

    const newMistakes = !isCorrect ? [...mistakes, questions[current]] : mistakes;
    const newClearedMistakes = isCorrect && type === "mistake" ? [...clearedMistakes, questions[current]] : clearedMistakes;
    setMistakes(newMistakes);
    setClearedMistakes(newClearedMistakes);

    setSelected("");
    setConfirmed(false);

    if (current + 1 < questions.length) setCurrent(current + 1);
    else {
      onComplete(newScore, newWeakTopics, newStrongTopics, newMistakes, newClearedMistakes);
      setCurrent(0);
      setScore(0);
      setWeakTopics({});
      setStrongTopics({});
      setMistakes([]);
      setClearedMistakes([]);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView style={styles.contentScroll} contentContainerStyle={styles.contentScrollContainer} showsVerticalScrollIndicator={false}>
        {type === "pyq" && questions[current]?.year && <Text style={styles.pyqMeta}>NORCET {questions[current].year} • PYQ</Text>}
        <Text style={styles.questionText}>Q{current + 1}: {questions[current].question}</Text>

        {questions[current].options.map((opt, i) => {
          const isSelected = selected === opt;
          const isCorrectOption = opt === questions[current].answer;

          let optionStyle = styles.optionButtonDefault;
          if (confirmed) {
            if (isCorrectOption) optionStyle = styles.optionButtonRevealCorrect;
            else if (isSelected) optionStyle = styles.optionButtonSelectedWrong;
          } else if (isSelected) {
            optionStyle = styles.optionButtonSelected;
          }

          return (
            <TouchableOpacity
              key={i}
              disabled={confirmed}
              activeOpacity={0.8}
              onPress={() => setSelected(opt)}
              style={[styles.optionButton, optionStyle]}
              accessibilityRole="button"
              accessibilityLabel={opt}
              accessibilityState={{ selected: isSelected, disabled: confirmed }}
            >
              <Text style={[styles.optionText, isSelected ? styles.optionTextSelected : styles.optionTextDefault]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}

        {confirmed && (
          <>
            <Text style={styles.explanationText} accessibilityLiveRegion="polite">
              Result: {selected === questions[current].answer ? "Correct" : "Incorrect"}
              {selected === questions[current].answer ? "" : ` • Correct: ${questions[current].answer}`}
            </Text>
            {(type === "pyq" || Boolean(questions[current]?.explanation)) && (
              <Text style={styles.explanationText}>
                Explanation: {questions[current]?.explanation || "No explanation available"}
              </Text>
            )}
          </>
        )}
      </ScrollView>

      <TouchableOpacity
        onPress={handleConfirmOrNext}
        disabled={!selected && !confirmed}
        style={[styles.confirmButton, selected || confirmed ? styles.confirmButtonEnabled : styles.confirmButtonDisabled]}
        accessibilityRole="button"
        accessibilityLabel={confirmed ? "Next Question" : "Confirm Answer"}
        accessibilityState={{ disabled: !selected && !confirmed }}
      >
        <Text style={styles.confirmText}>{confirmed ? "Next Question" : "Confirm Answer"}</Text>
      </TouchableOpacity>

      <TouchableOpacity
        onPress={onExit}
        style={styles.exitButton}
        accessibilityRole="button"
        accessibilityLabel="Exit quiz modes"
      >
        <Text style={styles.exitText}>← Exit Quiz Modes</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  loader: { marginTop: 32 },
  errorCard: {
    marginTop: 24,
    padding: 20,
    borderRadius: 16,
    backgroundColor: "#16212B",
    borderWidth: 1,
    borderColor: "#2B3B48",
    alignItems: "center",
  },
  failedTitle: { color: "#E8F0F8", textAlign: "center", fontSize: 18, fontWeight: "700", marginBottom: 8 },
  failedText: { color: "#9FB0C3", textAlign: "center", fontSize: 14, lineHeight: 20, marginBottom: 16 },
  retryButton: {
    minHeight: 44,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: "#4EDEA3",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 8,
  },
  retryText: { color: "#09141E", fontWeight: "700", fontSize: 14 },
  container: { marginTop: 16, flex: 1 },
  contentScroll: { flex: 1 },
  contentScrollContainer: { paddingBottom: 12 },
  pyqMeta: { color: "#888888", fontSize: 12, marginBottom: 4, textAlign: "center" },
  questionText: { color: "#ffffff", fontSize: 18, fontWeight: "600", marginBottom: 24, lineHeight: 24 },
  optionButton: { padding: 16, borderRadius: 16, marginBottom: 14, borderWidth: 1 },
  optionButtonSelected: { backgroundColor: "#4F46E5", borderColor: "rgba(129, 140, 248, 0.6)" },
  optionButtonSelectedWrong: { backgroundColor: "#DC2626", borderColor: "rgba(252, 165, 165, 0.8)" },
  optionButtonRevealCorrect: { backgroundColor: "#16A34A", borderColor: "rgba(134, 239, 172, 0.8)" },
  optionButtonDefault: { backgroundColor: "rgba(255,255,255,0.10)", borderColor: "rgba(255,255,255,0.15)" },
  optionText: { fontSize: 15, fontWeight: "500", lineHeight: 22 },
  optionTextSelected: { color: "#ffffff" },
  optionTextDefault: { color: "#e5e7eb" },
  explanationText: { color: "#aaaaaa", marginTop: 18, fontSize: 13, lineHeight: 18, textAlign: "left" },
  confirmButton: { paddingHorizontal: 16, paddingVertical: 16, borderRadius: 999, marginTop: 16 },
  confirmButtonEnabled: { backgroundColor: "#10B981" },
  confirmButtonDisabled: { backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.10)", opacity: 0.6 },
  confirmText: { color: "#ffffff", textAlign: "center", fontWeight: "700", letterSpacing: 1, textTransform: "uppercase", fontSize: 14 },
  exitButton: { marginTop: 12, minHeight: 44, paddingVertical: 10, alignItems: "center", justifyContent: "center" },
  exitText: { color: "#4EDEA3", fontWeight: "600" },
});
