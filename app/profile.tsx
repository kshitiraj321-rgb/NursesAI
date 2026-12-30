import React, { useState, useSyncExternalStore } from "react";
import { View, Text, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { signOut } from "firebase/auth";
import { auth } from "../firebase";
import { useAuth } from "../context/AuthContext";
import { practiceRepository } from "../data/practice/repository";
import { AppScreen } from "../components/ui/AppScreen";
import { AppHeader } from "../components/ui/AppHeader";
import { PrimaryButton } from "../components/ui/PrimaryButton";

export default function ProfileScreen() {
  const router = useRouter();
  const { user, uid } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

  // Re-render when practiceRepository updates (mastery/mistakes)
  useSyncExternalStore(
    practiceRepository.subscribe,
    practiceRepository.getCacheVersion,
    practiceRepository.getCacheVersion
  );

  const displayName =
    user?.displayName && user.displayName.trim().length > 0
      ? user.displayName.trim()
      : user?.email?.split("@")[0]?.trim() || "Nurse";

  const email = user?.email || "No email linked";
  const uidSnippet = uid ? `${uid.slice(0, 6)}...${uid.slice(-4)}` : "Signed out";

  const masteryMetrics = uid
    ? practiceRepository.getGlobalMasteryMetrics(uid)
    : { mastered: 0, improving: 0, totalAttempts: 0, accuracy: 0 };

  const activeMistakeCount = uid ? practiceRepository.getActiveMistakes(uid).length : 0;

  const performSignOut = async () => {
    setSigningOut(true);
    setSignOutError(null);
    try {
      await signOut(auth);
      router.replace("/login" as any);
    } catch {
      setSignOutError("Could not sign out right now. Please try again.");
    } finally {
      setSigningOut(false);
    }
  };

  const handleSignOutPress = () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out of NurseAI?", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: () => void performSignOut() },
    ]);
  };

  return (
    <AppScreen scrollable edges={["top", "bottom"]}>
      <AppHeader
        title="Profile"
        subtitle="Account details and canonical learning summary"
        showBack
      />

      {/* Identity Card */}
      <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-2xl p-5 mb-4">
        <View className="flex-row items-center">
          <View className="w-12 h-12 rounded-full bg-clinical-blue-light dark:bg-sky-950/60 border border-clinical-blue-border dark:border-sky-800 items-center justify-center mr-3">
            <Text className="text-clinical-blue dark:text-sky-300 font-bold text-lg">
              {displayName.charAt(0).toUpperCase()}
            </Text>
          </View>
          <View className="flex-1">
            <Text className="text-navy dark:text-white font-bold text-lg" numberOfLines={1}>
              {displayName}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-xs" numberOfLines={1}>
              {email}
            </Text>
            <Text className="text-muted dark:text-slate-500 text-[11px] mt-0.5">
              ID: {uidSnippet}
            </Text>
          </View>
        </View>
      </View>

      {/* Canonical Gen 2 Mastery Summary */}
      <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-2xl p-5 mb-4">
        <Text className="text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider mb-3">
          Learning Summary
        </Text>
        <View className="flex-row justify-between">
          <View className="flex-1 items-center py-2 px-1 rounded-xl bg-warm-bg dark:bg-slate-900 mr-2">
            <Text className="text-emerald-700 dark:text-emerald-400 text-xl font-bold">
              {masteryMetrics.mastered}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
              Mastered
            </Text>
          </View>
          <View className="flex-1 items-center py-2 px-1 rounded-xl bg-warm-bg dark:bg-slate-900 mx-1">
            <Text className="text-clinical-blue dark:text-sky-400 text-xl font-bold">
              {masteryMetrics.improving}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
              Improving
            </Text>
          </View>
          <View className="flex-1 items-center py-2 px-1 rounded-xl bg-warm-bg dark:bg-slate-900 ml-2">
            <Text className="text-rose-600 dark:text-rose-400 text-xl font-bold">
              {activeMistakeCount}
            </Text>
            <Text className="text-slate-500 dark:text-slate-400 text-[11px] mt-0.5">
              Active Mistakes
            </Text>
          </View>
        </View>
      </View>

      {/* Quick Navigation */}
      <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-2xl mb-6 overflow-hidden">
        <TouchableOpacity
          onPress={() => router.push("/(tabs)/progress" as any)}
          activeOpacity={0.7}
          className="px-5 py-4 flex-row items-center justify-between border-b border-border-subtle dark:border-slate-700 min-h-[52px]"
          accessibilityRole="button"
          accessibilityLabel="Open Progress dashboard"
        >
          <Text className="text-navy dark:text-white font-semibold text-sm">
            Progress & Mastery
          </Text>
          <Text className="text-slate-400 text-sm">→</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.push("/mistake-bank" as any)}
          activeOpacity={0.7}
          className="px-5 py-4 flex-row items-center justify-between border-b border-border-subtle dark:border-slate-700 min-h-[52px]"
          accessibilityRole="button"
          accessibilityLabel="Open Mistake Bank"
        >
          <Text className="text-navy dark:text-white font-semibold text-sm">
            Mistake Bank ({activeMistakeCount})
          </Text>
          <Text className="text-slate-400 text-sm">→</Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={() => router.push("/settings" as any)}
          activeOpacity={0.7}
          className="px-5 py-4 flex-row items-center justify-between min-h-[52px]"
          accessibilityRole="button"
          accessibilityLabel="Open Settings"
        >
          <Text className="text-navy dark:text-white font-semibold text-sm">
            Settings & About
          </Text>
          <Text className="text-slate-400 text-sm">→</Text>
        </TouchableOpacity>
      </View>

      {signOutError && (
        <View className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl p-3 mb-3">
          <Text className="text-rose-700 dark:text-rose-300 text-xs text-center">
            {signOutError}
          </Text>
        </View>
      )}

      {signingOut ? (
        <View className="py-4 items-center">
          <ActivityIndicator color="#e11d48" />
        </View>
      ) : (
        <PrimaryButton
          label="Sign Out"
          variant="rose"
          onPress={handleSignOutPress}
        />
      )}
    </AppScreen>
  );
}
