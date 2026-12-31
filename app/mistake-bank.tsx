import React from "react";
import { View, Text, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { practiceRepository } from "../data/practice/repository";
import { usePracticeStoreVersion } from "../hooks/usePracticeStoreVersion";
import { useAuth } from "../context/AuthContext";
import { MistakeListItem } from "../components/practice/MistakeListItem";
import { AppScreen } from "../components/ui/AppScreen";
import { AppHeader } from "../components/ui/AppHeader";
import { Pill } from "../components/ui/Pill";
import { AuthRequiredState } from "../components/ui/AuthRequiredState";

export default function MistakeBankScreen() {
  const router = useRouter();
  const { uid: userId } = useAuth();
  usePracticeStoreVersion();

  if (!userId) return <AuthRequiredState title="Mistake Bank" showBack />;

  const hydration = practiceRepository.getHydrationState(userId);
  if (hydration.status === "LOADING" || hydration.status === "UNHYDRATED") {
    return (
      <AppScreen edges={["top", "bottom"]}>
        <AppHeader
          title="Mistake Bank"
          subtitle="Focus on what you get wrong."
          showBack
          backText="Practice"
          onBack={() => router.replace("/(tabs)/practice" as any)}
        />
        <View
          className="flex-1 justify-center items-center px-4"
          accessibilityRole="progressbar"
          accessibilityLabel="Loading mistake bank"
        >
          <ActivityIndicator size="large" color="#0F766E" />
          <Text className="text-slate-500 dark:text-slate-400 mt-4 text-sm font-sans">
            Loading your mistake records...
          </Text>
        </View>
      </AppScreen>
    );
  }

  if (hydration.status === "ERROR") {
    return (
      <AppScreen edges={["top", "bottom"]}>
        <AppHeader
          title="Mistake Bank"
          subtitle="Focus on what you get wrong."
          showBack
          backText="Practice"
          onBack={() => router.replace("/(tabs)/practice" as any)}
        />
        <View className="flex-1 justify-center items-center px-4">
          <View className="bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/50 p-6 rounded-2xl items-center w-full max-w-sm">
            <Text className="text-rose-700 dark:text-rose-400 font-bold text-lg mb-2 text-center font-sans">
              Data Unavailable
            </Text>
            <Text className="text-slate-600 dark:text-slate-400 text-sm text-center leading-5 font-sans">
              Could not load your mistake records. Please try again later.
            </Text>
          </View>
        </View>
      </AppScreen>
    );
  }

  const activeMistakes = practiceRepository.getActiveMistakes(userId);
  const allMistakes = practiceRepository.getAllMistakes(userId);
  const resolvedCount = allMistakes.filter((m) => m.status === "RESOLVED").length;

  const handleViewMistakeDetail = (conceptId: string) => {
    router.push({
      pathname: "/mistake-detail" as any,
      params: { conceptId },
    });
  };

  const activeCountStr = String(activeMistakes.length).padStart(2, "0");

  return (
    <AppScreen scrollable edges={["top", "bottom"]}>
      {/* Back & Title Header */}
      <AppHeader
        title="Mistake Bank"
        subtitle="Focus on what you get wrong."
        showBack
        backText="Practice"
        onBack={() => router.replace("/(tabs)/practice" as any)}
      />

      {/* Active Weaknesses Header Card */}
      <View className="bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-800 rounded-[20px] p-5 mb-6 shadow-sm">
        <View className="flex-row items-center justify-between mb-2">
          <Text className="text-navy dark:text-white font-bold text-base font-sans">
            Active Weaknesses
          </Text>
          <Pill
            label={activeCountStr}
            variant={activeMistakes.length > 0 ? "error" : "success"}
            size="sm"
          />
        </View>

        <Text className="text-slate-500 dark:text-slate-400 text-xs leading-5 mb-5 font-sans">
          Concepts where retrieval errors occurred. Resolve each concept with 2 consecutive correct retrieval attempts.
        </Text>

        <View className="flex-row items-center justify-between">
          <View className="items-center flex-1 border-r border-border-subtle dark:border-slate-800">
            <Text className="text-navy dark:text-white font-bold text-2xl font-sans">
              {activeMistakes.length}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-semibold mt-1 font-sans">
              Active
            </Text>
          </View>

          <View className="items-center flex-1">
            <Text className="text-navy dark:text-white font-bold text-2xl font-sans">
              {resolvedCount}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-[10px] uppercase font-semibold mt-1 font-sans">
              Resolved
            </Text>
          </View>
        </View>
      </View>

      {/* Section Title */}
      <Text className="text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider mb-2 px-1 font-sans">
        Your Weak Concepts
      </Text>

      {/* Active Mistakes Grouped List */}
      <View className="bg-surface dark:bg-slate-900 border border-border-subtle dark:border-slate-800 rounded-[20px] overflow-hidden mb-6">
        {activeMistakes.map((m, index) => (
          <MistakeListItem
            key={m.id}
            mistake={m}
            onPressViewDetail={() => handleViewMistakeDetail(m.conceptId)}
          />
        ))}

        {/* Empty State when zero active mistakes */}
        {activeMistakes.length === 0 && (
          <View className="p-8 items-center">
            <Text className="text-navy dark:text-white font-bold text-lg mb-2 text-center font-sans">
              No Active Weaknesses
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-sm text-center leading-5 max-w-xs font-sans">
              Great job! All weak concepts have been resolved through successful retrieval sessions.
            </Text>
          </View>
        )}
      </View>
    </AppScreen>
  );
}
