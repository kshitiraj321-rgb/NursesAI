import { useLocalSearchParams, useRouter } from "expo-router";
import { ScrollView, Text, TouchableOpacity, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import React from "react";
import quickLearnNotes from "../data/quickLearnNotes.json";

interface Note {
  id: string;
  definition?: string;
  keyFacts?: string[];
  nursingPoints?: string[];
  examTrick?: string;
  revision60s?: string[];
  verified?: boolean;
  source?: string;
  tags?: string[];
  // New curated fields
  keyPoints?: string[];
  clinicalFeatures?: string[];
  diagnosis?: string[];
  management?: string[];
  examTricks?: string[];
  rapidRevision?: string[];
  verifiedLevel?: "legacy" | "ai_generated" | "curated";
}

export default function NotesScreen() {
  const { topic, subject } = useLocalSearchParams();
  const router = useRouter();

  const passedSubject = (subject as string) || "";
  const passedTopic = (topic as string) || "";

  const notes = React.useMemo(() => {
    const subjectData = quickLearnNotes.subjects.find(
      (s) => s.subject.toLowerCase() === passedSubject.toLowerCase()
    );

    if (subjectData) {
      const topicData = subjectData.topics.find(
        (t) => t.topic.toLowerCase() === passedTopic.toLowerCase()
      );
      if (topicData) {
        return topicData.notes as Note[];
      }
    }
    return [];
  }, [passedSubject, passedTopic]);

  return (
    <SafeAreaView className="flex-1 bg-warm-bg dark:bg-slate-900">
      <View className="flex-1 p-5 pt-3">
        <TouchableOpacity
          onPress={() => router.back()}
          className="mb-4 min-h-[44px] justify-center self-start"
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Text className="text-clinical-pine dark:text-teal-400 font-semibold text-[15px] font-sans">← Back</Text>
        </TouchableOpacity>

        <Text className="text-navy dark:text-white text-3xl font-bold tracking-tight mb-2">{topic as string}</Text>
        <Text className="text-slate-500 dark:text-slate-400 mb-6 text-sm">Subject: {(subject as string) || "Nursing"}</Text>

        <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
          {notes.length === 0 ? (
            <View className="bg-surface dark:bg-slate-800 p-5 rounded-2xl border border-border-subtle dark:border-slate-700 items-center">
              <Text className="text-slate-500 dark:text-slate-400 text-[15px] text-center">No notes available for this topic yet.</Text>
            </View>
          ) : (
            notes.map((note, index) => (
              <View key={note.id || index} className="bg-surface dark:bg-slate-800 p-5 rounded-2xl border border-border-subtle dark:border-slate-700 mb-5 shadow-sm">
                {note.verifiedLevel === "curated" && (
                  <View className="mb-4 self-start bg-clinical-pine/15 dark:bg-teal-500/20 px-3 py-1 rounded-full border border-clinical-pine/30 dark:border-teal-500/40">
                    <Text className="text-clinical-pine dark:text-teal-400 text-xs font-bold uppercase tracking-wider font-sans">Curated NORCET Notes ✨</Text>
                  </View>
                )}

                {note.definition && (
                  <View className="mb-4">
                    <Text className="text-clinical-pine dark:text-teal-400 font-bold mb-1 text-sm uppercase tracking-wider font-sans">Definition</Text>
                    <Text className="text-navy dark:text-white text-[15px] leading-6 font-sans">{note.definition}</Text>
                  </View>
                )}

                {(note.keyFacts || note.keyPoints) && (note.keyFacts?.length || 0) + (note.keyPoints?.length || 0) > 0 && (
                  <View className="mb-4">
                    <Text className="text-emerald-700 dark:text-green-400 font-bold mb-2 text-sm uppercase tracking-wider">Key Facts</Text>
                    {(note.keyPoints || note.keyFacts || []).map((fact, i) => (
                      <View key={i} className="flex-row mb-1 pr-4">
                        <Text className="text-emerald-700 dark:text-green-400 mr-2">•</Text>
                        <Text className="text-slate-700 dark:text-slate-300 text-[14px] leading-5">{fact}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {note.clinicalFeatures && note.clinicalFeatures.length > 0 && (
                  <View className="mb-4">
                    <Text className="text-rose-700 dark:text-red-400 font-bold mb-2 text-sm uppercase tracking-wider">Clinical Features</Text>
                    {note.clinicalFeatures.map((feat, i) => (
                      <View key={i} className="flex-row mb-1 pr-4">
                        <Text className="text-rose-700 dark:text-red-400 mr-2">•</Text>
                        <Text className="text-slate-700 dark:text-slate-300 text-[14px] leading-5">{feat}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {note.diagnosis && note.diagnosis.length > 0 && (
                  <View className="mb-4">
                    <Text className="text-indigo-700 dark:text-indigo-400 font-bold mb-2 text-sm uppercase tracking-wider">Diagnosis</Text>
                    {note.diagnosis.map((diag, i) => (
                      <View key={i} className="flex-row mb-1 pr-4">
                        <Text className="text-indigo-700 dark:text-indigo-400 mr-2">•</Text>
                        <Text className="text-slate-700 dark:text-slate-300 text-[14px] leading-5">{diag}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {note.management && note.management.length > 0 && (
                  <View className="mb-4">
                    <Text className="text-teal-700 dark:text-teal-400 font-bold mb-2 text-sm uppercase tracking-wider">Management</Text>
                    {note.management.map((mgmt, i) => (
                      <View key={i} className="flex-row mb-1 pr-4">
                        <Text className="text-teal-700 dark:text-teal-400 mr-2">•</Text>
                        <Text className="text-slate-700 dark:text-slate-300 text-[14px] leading-5">{mgmt}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {note.nursingPoints && note.nursingPoints.length > 0 && (
                  <View className="mb-4">
                    <Text className="text-clinical-blue dark:text-sky-400 font-bold mb-2 text-sm uppercase tracking-wider">Nursing Points</Text>
                    {note.nursingPoints.map((point, i) => (
                      <View key={i} className="flex-row mb-1 pr-4">
                        <Text className="text-clinical-blue dark:text-sky-400 mr-2">•</Text>
                        <Text className="text-slate-700 dark:text-slate-300 text-[14px] leading-5">{point}</Text>
                      </View>
                    ))}
                  </View>
                )}

                {(note.examTrick || (note.examTricks && note.examTricks.length > 0)) && (
                  <View className="mb-4 bg-amber-50 dark:bg-orange-500/10 p-3 rounded-lg border border-amber-200 dark:border-orange-500/20">
                    <Text className="text-amber-800 dark:text-orange-400 font-bold mb-1 text-sm uppercase tracking-wider">Exam Trick 💡</Text>
                    {note.examTricks ? (
                      note.examTricks.map((trick, i) => (
                        <View key={i} className="flex-row mb-1 pr-4 mt-1">
                          <Text className="text-amber-800 dark:text-orange-400 mr-2">•</Text>
                          <Text className="text-amber-900 dark:text-orange-200 text-[14px] leading-5">{trick}</Text>
                        </View>
                      ))
                    ) : (
                      <Text className="text-amber-900 dark:text-orange-200 text-[14px] leading-5">{note.examTrick}</Text>
                    )}
                  </View>
                )}

                {(note.revision60s || note.rapidRevision) && (note.revision60s?.length || 0) + (note.rapidRevision?.length || 0) > 0 && (
                  <View className="mt-2">
                    <Text className="text-amber-700 dark:text-yellow-400 font-bold mb-2 text-sm uppercase tracking-wider">60s Revision</Text>
                    {(note.rapidRevision || note.revision60s || []).map((rev, i) => (
                      <View key={i} className="flex-row mb-1 pr-4">
                        <Text className="text-amber-700 dark:text-yellow-400 mr-2">⚡</Text>
                        <Text className="text-slate-700 dark:text-slate-300 text-[14px] leading-5">{rev}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            ))
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
