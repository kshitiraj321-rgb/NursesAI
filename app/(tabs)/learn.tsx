import React, { useState, useMemo, useEffect } from "react";
import { View, Text, TextInput, TouchableOpacity } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { knowledgeRepository } from "../../data/knowledge/repository";
import {
  AppScreen,
  AppHeader,
  SectionHeader,
  AnimatedPressable,
} from "../../components/ui";

const LAST_TOPIC_KEY = "nurseai_learn_last_topic_id";
const LAST_CONCEPT_KEY = "nurseai_learn_last_concept_id";

/**
 * Learn Hub — SLICE 2 Redesign
 *
 * Primary hierarchy: Continue Learning → Subjects
 * Answers: "What should I learn next?"
 * No invented statistics, streaks, XP, or fake data.
 */
export default function LearnScreen() {
  const [searchQuery, setSearchQuery] = useState("");
  const [lastViewedTopicId, setLastViewedTopicId] = useState<string | null>(null);
  const [lastViewedConceptId, setLastViewedConceptId] = useState<string | null>(null);
  const subjects = knowledgeRepository.getAllSubjects();

  useEffect(() => {
    let active = true;
    void Promise.all([
      AsyncStorage.getItem(LAST_TOPIC_KEY),
      AsyncStorage.getItem(LAST_CONCEPT_KEY),
    ])
      .then(([savedTopic, savedConcept]) => {
        if (!active) return;
        if (savedTopic) setLastViewedTopicId(savedTopic);
        if (savedConcept) setLastViewedConceptId(savedConcept);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Continue Learning — uses persisted last-viewed topic/concept, falling back to [0]
  const persistedTopic = lastViewedTopicId
    ? knowledgeRepository.getTopicById(lastViewedTopicId)
    : undefined;
  const fallbackSubject = subjects.length > 0 ? subjects[0] : undefined;
  const continueSubject = persistedTopic
    ? knowledgeRepository.getSubjectById(persistedTopic.subjectId) ?? fallbackSubject
    : fallbackSubject;
  const continueTopics = continueSubject
    ? knowledgeRepository.getTopicsForSubject(continueSubject.id)
    : [];
  const continueTopic = persistedTopic ?? (continueTopics.length > 0 ? continueTopics[0] : undefined);
  const continueConcepts = continueTopic
    ? knowledgeRepository.getConceptsForTopic(continueTopic.id)
    : [];
  const persistedConcept = lastViewedConceptId
    ? continueConcepts.find((c) => c.id === lastViewedConceptId)
    : undefined;
  const continueConcept = persistedConcept ?? (continueConcepts.length > 0 ? continueConcepts[0] : undefined);

  const filteredSubjects = useMemo(() => {
    if (!searchQuery.trim()) return subjects;
    const q = searchQuery.toLowerCase();
    return subjects.filter((s) => {
      const subjectMatches =
        s.displayName.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        Boolean(s.description && s.description.toLowerCase().includes(q));
      if (subjectMatches) return true;

      const sTopics = knowledgeRepository.getTopicsForSubject(s.id);
      return sTopics.some((t) => {
        const topicMatches =
          (t.displayName && t.displayName.toLowerCase().includes(q)) ||
          t.name.toLowerCase().includes(q);
        if (topicMatches) return true;
        const tConcepts = knowledgeRepository.getConceptsForTopic(t.id);
        return tConcepts.some(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            Boolean(c.content && c.content.toLowerCase().includes(q))
        );
      });
    });
  }, [subjects, searchQuery]);

  const handleSelectSubject = (subjectId: string) => {
    router.push({ pathname: "/topics", params: { subjectId } });
  };

  const handleContinueLearning = () => {
    if (continueTopic && continueConcept) {
      setLastViewedTopicId(continueTopic.id);
      setLastViewedConceptId(continueConcept.id);
      void AsyncStorage.setItem(LAST_TOPIC_KEY, continueTopic.id).catch(() => {});
      void AsyncStorage.setItem(LAST_CONCEPT_KEY, continueConcept.id).catch(() => {});
      router.push({
        pathname: "/concept-detail",
        params: { topicId: continueTopic.id, conceptId: continueConcept.id },
      });
    } else if (continueSubject) {
      handleSelectSubject(continueSubject.id);
    }
  };

  const isSearching = searchQuery.trim().length > 0;

  return (
    <AppScreen scrollable edges={["top"]}>
      <AppHeader title="Learn" subtitle="Clinical knowledge library" showHome />

      {/* ── Continue Learning ─────────────────────────────────────────── */}
      {!isSearching && continueSubject && continueTopic && (
        <View className="mb-6">
          <SectionHeader title="Continue Learning" />
          <TouchableOpacity
            onPress={handleContinueLearning}
            activeOpacity={0.92}
            accessibilityRole="button"
            accessibilityLabel={`Continue learning ${continueTopic.displayName || continueTopic.name}`}
            className="bg-clinical-pine rounded-[20px] p-5 min-h-[54px]"
          >
            <Text className="text-teal-100 text-xs font-semibold uppercase tracking-widest mb-1 font-sans">
              {continueSubject.displayName}
            </Text>
            <Text className="text-white font-bold text-xl leading-snug mb-1 font-sans">
              {continueTopic.displayName || continueTopic.name}
            </Text>
            {continueConcept && (
              <Text className="text-teal-100/80 text-sm mb-4 font-sans">
                Up next: {continueConcept.title}
              </Text>
            )}
            <View className="flex-row items-center justify-between">
              <Text className="text-white font-bold text-[15px] font-sans">Continue →</Text>
              <Text className="text-teal-200/60 text-xs font-sans">
                {continueConcepts.length} concepts
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      )}

      {/* ── Search ───────────────────────────────────────────────────── */}
      <View className="mb-5">
        <View className="bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-700 rounded-full flex-row items-center px-4 min-h-[50px]">
          <Text className="text-muted text-sm mr-2">🔍</Text>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search subjects and topics…"
            placeholderTextColor="#94A3B8"
            className="flex-1 text-navy dark:text-white text-sm py-2.5 font-sans"
            accessibilityLabel="Search subjects and topics"
          />
          {searchQuery.length > 0 && (
            <AnimatedPressable onPress={() => setSearchQuery("")}>
              <View className="ml-1 items-center justify-center w-7 h-7 rounded-full bg-slate-100 dark:bg-slate-700">
                <Text className="text-slate-500 dark:text-slate-300 text-xs font-bold">✕</Text>
              </View>
            </AnimatedPressable>
          )}
        </View>
      </View>

      {/* ── Subjects ─────────────────────────────────────────────────── */}
      <View className="mb-6">
        <SectionHeader
          title={isSearching ? `Results (${filteredSubjects.length})` : `Subjects (${subjects.length})`}
          subtitle={isSearching ? undefined : "Clinical nursing taxonomy"}
        />

        {filteredSubjects.map((subject, index) => {
          const topicCount = knowledgeRepository.getTopicsForSubject(subject.id).length;
          const isLast = index === filteredSubjects.length - 1;

          return (
            <TouchableOpacity
              key={subject.id}
              onPress={() => handleSelectSubject(subject.id)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Open ${subject.displayName}`}
              className={`bg-surface dark:bg-slate-800 flex-row items-center px-5 py-4 min-h-[64px] ${
                index === 0 ? "rounded-t-3xl" : ""
              } ${isLast ? "rounded-b-3xl" : ""} border-x border-t border-border-subtle dark:border-slate-700 ${
                isLast ? "border-b" : ""
              }`}
            >
              {/* Left: text */}
              <View className="flex-1 mr-3">
                <Text className="text-navy dark:text-white font-bold text-[15px] leading-snug font-sans">
                  {subject.displayName}
                </Text>
                {subject.description ? (
                  <Text className="text-slate-body dark:text-slate-400 text-xs leading-4 mt-1 font-sans" numberOfLines={1}>
                    {subject.description}
                  </Text>
                ) : null}
              </View>
              {/* Right: count + chevron */}
              <View className="flex-row items-center">
                <Text className="text-muted dark:text-slate-500 text-xs mr-2 font-sans font-medium">
                  {topicCount} topics
                </Text>
                <Text className="text-muted dark:text-slate-500 text-base">›</Text>
              </View>
            </TouchableOpacity>
          );
        })}

        {filteredSubjects.length === 0 && (
          <View className="bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-800 rounded-xl p-6 items-center">
            <Text className="text-slate-500 dark:text-slate-400 text-sm text-center">
              No subjects found for &quot;{searchQuery}&quot;.
            </Text>
          </View>
        )}
      </View>
    </AppScreen>
  );
}
