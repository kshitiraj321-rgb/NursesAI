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
      <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-5 mb-4">
        <Text className="text-[#4EDEA3] text-[11px] font-bold uppercase tracking-widest mb-3">
          App Info
        </Text>
        <View className="flex-row justify-between py-2.5 border-b border-[#1F3144]">
          <Text className="text-[#94A3B8] text-sm">Version</Text>
          <Text className="text-[#D8E4F2] text-sm font-semibold">{APP_VERSION}</Text>
        </View>
        <View className="flex-row justify-between py-2.5">
          <Text className="text-[#94A3B8] text-sm">Appearance</Text>
          <Text className="text-[#4EDEA3] text-sm font-semibold">
            Dark Slate & Clinical Mint
          </Text>
        </View>
      </View>

      {/* Account & Governance Links */}
      <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl mb-4 overflow-hidden">
        <TouchableOpacity
          onPress={() => router.push("/profile" as any)}
          activeOpacity={0.7}
          className="px-5 py-4 flex-row items-center justify-between border-b border-[#1F3144] min-h-[54px]"
          accessibilityRole="button"
          accessibilityLabel="View Profile"
        >
          <Text className="text-[#D8E4F2] font-semibold text-sm">
            Account & Profile
          </Text>
          <Text className="text-[#4EDEA3] text-base font-bold">→</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => router.push("/toolbox/professional-hub" as any)}
          activeOpacity={0.7}
          className="px-5 py-4 flex-row items-center justify-between border-b border-[#1F3144] min-h-[54px]"
          accessibilityRole="button"
          accessibilityLabel="Open Working Nurse CPD Catalog"
        >
          <Text className="text-[#D8E4F2] font-semibold text-sm">
            Working Nurse CPD (Drafts)
          </Text>
          <Text className="text-[#4EDEA3] text-base font-bold">→</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => router.push("/clinical-review" as any)}
          activeOpacity={0.7}
          className="px-5 py-4 flex-row items-center justify-between min-h-[54px]"
          accessibilityRole="button"
          accessibilityLabel="Open Clinical Review Queue (authorized reviewers only)"
        >
          <View className="flex-1 mr-3">
            <Text className="text-[#D8E4F2] font-semibold text-sm">
              Clinical Review Queue
            </Text>
            <Text className="text-[#94A3B8] text-[11px]">
              Authorized reviewers only (backend RBAC enforced)
            </Text>
          </View>
          <Text className="text-[#4EDEA3] text-base font-bold">→</Text>
        </TouchableOpacity>
      </View>

      {/* Clinical Safety & AI Provenance Disclaimer (OS-independent AAA contrast) */}
      <View className="bg-[#241A09] border border-[#D97706] rounded-2xl p-5 mb-6">
        <Text className="text-[#FDE68A] text-xs font-bold uppercase tracking-wider mb-2">
          ⚠ Clinical Safety & AI Disclaimer
        </Text>
        <Text className="text-[#FEF3C7] text-xs leading-5">
          NurseAI is an educational study companion for nursing exams and revision.
          AI-generated explanations and study summaries must never replace clinical
          judgment, institutional protocols, or official drug references. Only
          human-verified, published references are eligible for grounded clinical
          citations.
        </Text>
      </View>

      {signOutError && (
        <View
          accessibilityRole="alert"
          className="bg-[#2C1215] border border-[#F87171]/60 rounded-xl p-3 mb-3"
        >
          <Text className="text-[#FECACA] text-xs text-center">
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
