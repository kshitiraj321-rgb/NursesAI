import React, { useState } from "react";
import { View, Text, TouchableOpacity, Alert, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { signOut } from "firebase/auth";
import { auth } from "../firebase";
import { AppScreen } from "../components/ui/AppScreen";
import { AppHeader } from "../components/ui/AppHeader";
import { PrimaryButton } from "../components/ui/PrimaryButton";

const APP_VERSION = "1.0.0";

export default function SettingsScreen() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);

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
        title="Settings"
        subtitle="App details, appearance, and clinical safety notes"
        showBack
      />

      {/* App Information */}
      <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-2xl p-5 mb-4">
        <Text className="text-slate-500 dark:text-slate-400 text-xs font-bold uppercase tracking-wider mb-3">
          App Info
        </Text>
        <View className="flex-row justify-between py-2 border-b border-border-subtle dark:border-slate-700">
          <Text className="text-slate-600 dark:text-slate-300 text-sm">Version</Text>
          <Text className="text-navy dark:text-white text-sm font-semibold">{APP_VERSION}</Text>
        </View>
        <View className="flex-row justify-between py-2">
          <Text className="text-slate-600 dark:text-slate-300 text-sm">Appearance</Text>
          <Text className="text-navy dark:text-white text-sm font-semibold">
            Follows System (Light-First Clinical)
          </Text>
        </View>
      </View>

      {/* Account Link */}
      <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 rounded-2xl mb-4 overflow-hidden">
        <TouchableOpacity
          onPress={() => router.push("/profile" as any)}
          activeOpacity={0.7}
          className="px-5 py-4 flex-row items-center justify-between min-h-[52px]"
          accessibilityRole="button"
          accessibilityLabel="View Profile"
        >
          <Text className="text-navy dark:text-white font-semibold text-sm">
            Account & Profile
          </Text>
          <Text className="text-slate-400 text-sm">→</Text>
        </TouchableOpacity>
      </View>

      {/* Clinical Safety & AI Provenance Disclaimer */}
      <View className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 rounded-2xl p-5 mb-6">
        <Text className="text-amber-800 dark:text-amber-300 text-xs font-bold uppercase tracking-wider mb-2">
          Clinical Safety & AI Disclaimer
        </Text>
        <Text className="text-amber-900 dark:text-amber-200 text-xs leading-5">
          NurseAI is an educational study companion for nursing exams and revision.
          AI-generated explanations and study summaries must never replace clinical
          judgment, institutional protocols, or official drug references. Only
          human-verified, published references are eligible for grounded clinical
          citations.
        </Text>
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
