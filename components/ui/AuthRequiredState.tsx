import React from "react";
import { View, Text } from "react-native";
import { useRouter } from "expo-router";
import { AppScreen } from "./AppScreen";
import { AppHeader } from "./AppHeader";
import { PrimaryButton } from "./PrimaryButton";

interface AuthRequiredStateProps {
  title: string;
  message?: string;
  showBack?: boolean;
}

/**
 * Reusable dark-theme authentication fallback so protected routes never render
 * a blank screen when `userId` is missing.
 */
export function AuthRequiredState({
  title,
  message = "Please sign in to access your learning progress and practice data.",
  showBack = false,
}: AuthRequiredStateProps) {
  const router = useRouter();

  return (
    <AppScreen edges={["top", "bottom"]}>
      <AppHeader title={title} showBack={showBack} showHome={!showBack} />
      <View className="flex-1 justify-center items-center px-6">
        <View className="bg-surface border border-border-subtle rounded-2xl p-6 items-center w-full max-w-sm">
          <Text className="text-navy font-bold text-lg mb-2 text-center">
            Sign In Required
          </Text>
          <Text className="text-slate-body text-sm text-center leading-5 mb-6">
            {message}
          </Text>
          <View className="w-full">
            <PrimaryButton
              label="Go to Sign In"
              onPress={() => router.replace("/login" as any)}
            />
          </View>
        </View>
      </View>
    </AppScreen>
  );
}
