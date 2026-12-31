import React, { useMemo } from "react";
import { View, Text, ActivityIndicator } from "react-native";
import { router } from "expo-router";
import { practiceRepository } from "../../data/practice/repository";
import { usePracticeStoreVersion } from "../../hooks/usePracticeStoreVersion";
import { useAuth } from "../../context/AuthContext";
import type { PracticeMode } from "../../data/types/practice";
import {
  AppScreen,
  AppHeader,
  SectionHeader,
  PrimaryButton,
  Pill,
} from "../../components/ui";
import { AuthRequiredState } from "../../components/ui/AuthRequiredState";
import { ModeCard } from "../../components/practice/ModeCard";

interface ModeDefinition {
  mode: PracticeMode;
  title: string;
  subtitle: string;
  icon: string;
  badge: string;
}

const PRACTICE_MODES: ModeDefinition[] = [
  {
    mode: "CONCEPT_CHECK",
    title: "1-Minute Concept Check",
    subtitle: "Rapid single-concept recall & key diagnostic cues",
    icon: "⚡",
    badge: "1 Min",
  },
  {
    mode: "MCQ",
    title: "Scenario MCQ Practice",
    subtitle: "Clinical scenario questions anchored to concepts",
    icon: "📝",
    badge: "Standard",
  },
  {
    mode: "MNEMONIC_RECALL",
    title: "Mnemonic Acronym Recall",
    subtitle: "Reinforce memory hooks & acronym expansions",
    icon: "💡",
    badge: "Memory",
  },
  {
    mode: "CASE_RECOGNITION",
    title: "Case & Cue Recognition",
    subtitle: "Patient vignette pattern matching for priority care",
    icon: "🩺",
    badge: "Clinical",
  },
];

export default function PracticeScreen() {
  const { uid: userId } = useAuth();
  const storeVersion = usePracticeStoreVersion();

  const rec = useMemo(
    () => (userId ? practiceRepository.getRecommendedNextAction(userId) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [userId, storeVersion]
  );

  const modeCounts = useMemo(() => {
    const counts = {} as Record<PracticeMode, number>;
    for (const item of PRACTICE_MODES) {
      counts[item.mode] = practiceRepository.getQuestionsForMode(item.mode).length;
    }
    return counts;
  }, []);

  const modeNeedsReview = useMemo(() => {
    const draftFlags = {} as Record<PracticeMode, boolean>;
    for (const item of PRACTICE_MODES) {
      const modeQs = practiceRepository.getQuestionsForMode(item.mode);
      draftFlags[item.mode] =
        (item.mode === "CONCEPT_CHECK" || item.mode === "MNEMONIC_RECALL") &&
        modeQs.some((q) => q.meta?.verificationStatus !== "HUMAN_VERIFIED" && q.meta?.verificationStatus !== "PUBLISHED");
    }
    return draftFlags;
  }, []);

  if (!userId) return <AuthRequiredState title="Practice" />;
  const activeMistakes = practiceRepository.getActiveMistakes(userId);
  const adaptiveRecs = practiceRepository.getAdaptiveRecommendations(userId, undefined, 3);
  const hydration = practiceRepository.getHydrationState(userId);
  const dueCount = hydration.status === "HYDRATED" ? practiceRepository.getDueForReview(userId).length : 0;

  const handleLaunchMode = (mode: PracticeMode) => {
    router.push({
      pathname: "/practice-session",
      params: { mode },
    });
  };

  const handleOpenMistakeBank = () => {
    router.push("/mistake-bank");
  };

  return (
    <AppScreen scrollable edges={["top"]}>
      {/* Header */}
      <AppHeader
        title="Practice"
        subtitle="Strengthen what you know. Fix what you miss."
        showHome
      />

      {/* Recommended Next Action */}
      <View className="mb-6">
        <SectionHeader title="Recommended Next" />
        <View className="bg-[#16212B] border border-[#4EDEA3]/40 rounded-[20px] p-5 min-h-[54px]">
          <View className="flex-row items-center justify-between mb-2">
            <View className="flex-row items-center flex-1 mr-2" accessibilityRole="header">
              <Text className="text-xl mr-2">🧭</Text>
              <Text className="text-[#4EDEA3] font-bold text-lg flex-1 font-sans">
                Recommendation
              </Text>
            </View>
            {(() => {
              if (!rec || rec.status === "UNAVAILABLE") {
                return <Pill label="Checking..." variant="info" size="sm" />;
              }
              if (rec.status === "ERROR") {
                return <Pill label="Unavailable" variant="warning" size="sm" />;
              }
              if (rec.action === "REVIEW_MISTAKES") {
                return <Pill label={`${rec.count} Due`} variant="error" size="sm" />;
              }
              if (rec.action === "SPACED_REVIEW") {
                return <Pill label={`${rec.count} Due`} variant="info" size="sm" />;
              }
              return <Pill label="Ready" variant="success" size="sm" />;
            })()}
          </View>

          <Text className="text-teal-100/90 text-sm leading-5 mb-5 font-sans">
            {(() => {
              if (!rec || rec.status === "UNAVAILABLE") return "Loading practice data...";
              if (rec.status === "ERROR") return "Unable to load recommendation.";
              return rec.reason;
            })()}
          </Text>

          {(() => {
            if (!rec || rec.status !== "AVAILABLE" || rec.action === "NONE") return null;

            let label = "";
            let variant: "emerald" | "primary" | "rose" | "outline" | "white" = "white";
            let onPress = () => {};

            switch (rec.action) {
              case "REVIEW_MISTAKES":
                label = "Review Mistakes →";
                variant = "white";
                onPress = handleOpenMistakeBank;
                break;
              case "SPACED_REVIEW":
                label = "Start Spaced Review →";
                variant = "white";
                onPress = () => router.push({ pathname: "/practice-session", params: { isReviewSession: "true" } });
                break;
              case "PRACTICE":
                label = "Start Practice →";
                variant = "white";
                onPress = () => handleLaunchMode("MCQ");
                break;
            }

            return (
              <PrimaryButton
                label={label}
                variant={variant}
                onPress={onPress}
              />
            );
          })()}
        </View>
      </View>

      {/* Active Mistake Review Card */}
      <View className="mb-6">
        <SectionHeader title="Your Focus" />
        <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-[20px] p-5 min-h-[54px]">
          <View className="flex-row items-center justify-between mb-2">
            <View className="flex-row items-center flex-1 mr-2">
              <Text className="text-xl mr-2">🚨</Text>
              <Text className="text-navy dark:text-white font-bold text-base flex-1 font-sans">
                Active Mistake Review
              </Text>
            </View>
            <Pill
              label={`${activeMistakes.length} Weak`}
              variant={activeMistakes.length > 0 ? "error" : "success"}
              size="sm"
            />
          </View>

          <Text className="text-slate-body dark:text-slate-400 text-[13px] leading-5 mb-4 font-sans">
            {activeMistakes.length > 0
              ? `${activeMistakes.length} concepts require 2 consecutive correct retrieval attempts to resolve.`
              : "All weak concepts resolved! Keep practicing to maintain retrieval strength."}
          </Text>

          <PrimaryButton
            label={activeMistakes.length > 0 ? "Review Mistakes →" : "Open Mistake Bank"}
            variant={activeMistakes.length > 0 ? "rose" : "primary"}
            onPress={handleOpenMistakeBank}
          />
        </View>
      </View>

      {/* Spaced Review Card */}
      <View className="mb-6">
        <SectionHeader title="Retention" />
        <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-[20px] p-5 min-h-[54px]">
          <View className="flex-row items-center justify-between mb-2">
            <View className="flex-row items-center flex-1 mr-2" accessibilityRole="header">
              <Text className="text-xl mr-2">🧠</Text>
              <Text className="text-navy dark:text-white font-bold text-base flex-1 font-sans">
                Spaced Review
              </Text>
            </View>
            {(() => {
              if (hydration.status === "LOADING" || hydration.status === "UNHYDRATED") {
                return (
                  <View className="flex-row items-center" accessibilityLabel="Loading spaced review status">
                    <ActivityIndicator size="small" color="#0d9488" />
                  </View>
                );
              }
              if (hydration.status === "ERROR") {
                return <Pill label="Data Error" variant="error" size="sm" />;
              }
              if (dueCount === 0) {
                return <Pill label="No Review Due" variant="success" size="sm" />;
              }
              return <Pill label={`${dueCount} Due`} variant="info" size="sm" />;
            })()}
          </View>

          <Text className="text-slate-body dark:text-slate-400 text-[13px] leading-5 mb-4 font-sans" accessibilityLabel="Review concepts due for retention practice">
            {(() => {
              if (hydration.status === "LOADING" || hydration.status === "UNHYDRATED") {
                return "Checking for concepts due for retention practice...";
              }
              if (hydration.status === "ERROR") {
                return "Unable to load review status. Please try again later.";
              }
              if (dueCount === 0) {
                return "You have no concepts due for review. Keep practicing to build mastery!";
              }
              return `${dueCount} concepts are due for proactive time-based retention practice.`;
            })()}
          </Text>

          <PrimaryButton
            label={dueCount > 0 ? "Start Review →" : "No Review Due"}
            variant="primary"
            onPress={() => router.push({ pathname: "/practice-session", params: { isReviewSession: "true" } })}
            disabled={dueCount === 0 || hydration.status !== "HYDRATED"}
          />
        </View>
      </View>

      {/* Global Progress Dashboard & Timed Mock Exam Entry */}
      <View className="mb-6 gap-3">
        <View className="bg-[#16212B] border border-[#4EDEA3]/40 rounded-xl overflow-hidden">
          <PrimaryButton
            label="⏱ Timed NORCET Mock Exam Simulator →"
            variant="emerald"
            onPress={() => router.push("/mock-exam" as any)}
          />
        </View>
        <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-xl overflow-hidden">
          <PrimaryButton 
            label="📊 View Global Progress Dashboard →"
            variant="outline"
            onPress={() => router.push("/progress")}
          />
        </View>
      </View>

      {/* M5 — Explainable Adaptive Learning Queue */}
      <View className="mb-6">
        <SectionHeader
          title="Adaptive Study Plan"
          subtitle="Explainable priorities from your Gen 2 attempt & mastery history"
        />
        <View className="bg-[#16212B] border border-[#1F3144] rounded-[20px] p-4 gap-3">
          <PrimaryButton
            label="Start Adaptive Session →"
            variant="emerald"
            onPress={() =>
              router.push({
                pathname: "/practice-session",
                params: { isAdaptiveSession: "true" },
              })
            }
          />
          {adaptiveRecs.map((rec) => (
            <View
              key={rec.recommendationId}
              className="border-b border-[#1F3144] pb-3 last:border-b-0 last:pb-0"
            >
              <View className="flex-row items-center justify-between mb-1">
                <Text className="text-[#4EDEA3] text-[10px] font-bold uppercase tracking-wider">
                  {rec.action.replace(/_/g, " ")} • {rec.recommendedMode.replace(/_/g, " ")}
                </Text>
                <Pill label={`P${rec.priorityScore}`} variant="info" size="sm" />
              </View>
              <Text className="text-[#D8E4F2] text-xs leading-5 mb-1">
                {rec.reason}
              </Text>
              <Text className="text-[#94A3B8] text-[10px] mb-2">
                Factors: {rec.contributingFactors.join(" • ")}
              </Text>
              <PrimaryButton
                label={
                  rec.action === "REVIEW_MISTAKES"
                    ? "Practice This Concept →"
                    : rec.action === "SPACED_REVIEW"
                      ? "Open Spaced Review →"
                      : "Start Recommended Mode →"
                }
                variant="outline"
                onPress={() => {
                  if (rec.conceptId) {
                    router.push({
                      pathname: "/practice-session",
                      params: { conceptId: rec.conceptId, mode: rec.recommendedMode },
                    });
                  } else if (rec.action === "SPACED_REVIEW") {
                    router.push({
                      pathname: "/practice-session",
                      params: { isReviewSession: "true" },
                    });
                  } else {
                    handleLaunchMode(rec.recommendedMode);
                  }
                }}
              />
            </View>
          ))}
          <Text className="text-[#64748B] text-[10px] leading-4">
            Provenance notice: Questions awaiting human clinical review are labeled
            REVIEW_REQUIRED_AI and are never presented as official PYQs or clinically verified
            content.
          </Text>
        </View>
      </View>

      {/* Practice Modes */}
      <View className="mb-6">
        <SectionHeader
          title="Practice Modes"
          subtitle="Concept-anchored active practice loops"
        />

        {PRACTICE_MODES.map((item) => {
          const count = modeCounts[item.mode] ?? 0;
          if (count === 0) {
            return (
              <View
                key={item.mode}
                accessible
                accessibilityLabel={`${item.title}, Coming soon, 0 questions available`}
                accessibilityState={{ disabled: true }}
                className="bg-surface dark:bg-slate-800/60 border border-border-subtle dark:border-slate-700 p-5 rounded-[20px] mb-3 flex-row items-center justify-between min-h-[74px] opacity-60"
              >
                <View className="flex-row items-center flex-1 mr-2">
                  <Text className="text-3xl mr-3">{item.icon}</Text>
                  <View className="flex-1">
                    <View className="flex-row items-center justify-between mb-1">
                      <Text className="text-navy dark:text-white font-bold text-[15px] font-sans">
                        {item.title}
                      </Text>
                      <Pill label="Coming Soon • 0 Questions" variant="warning" size="sm" />
                    </View>
                    <Text className="text-slate-body dark:text-slate-400 text-sm leading-5 font-sans">
                      {item.subtitle}
                    </Text>
                  </View>
                </View>
              </View>
            );
          }

          const badgeLabel = modeNeedsReview[item.mode]
            ? "Draft • Review Required"
            : item.badge;

          return (
            <ModeCard
              key={item.mode}
              mode={item.mode}
              title={item.title}
              subtitle={`${item.subtitle} (${count} available)`}
              icon={item.icon}
              badge={badgeLabel}
              onPress={() => handleLaunchMode(item.mode)}
            />
          );
        })}
      </View>
    </AppScreen>
  );
}
