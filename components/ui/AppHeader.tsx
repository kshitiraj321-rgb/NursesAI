/**
 * NurseAI UI Primitive — AppHeader
 *
 * Quiet clinical screen header supporting title, subtitle, back action, and optional right action.
 *
 * Light-first: deep navy title (#0E1E3A via navy token) on warm off-white background.
 * Dark mode support retained.
 */

import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { MaterialIcons } from "@expo/vector-icons";
import { IconSymbol } from "./icon-symbol";

interface AppHeaderProps {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  backText?: string;
  onBack?: () => void;
  showHome?: boolean;
  rightAction?: React.ReactNode;
}

export function AppHeader({
  title,
  subtitle,
  showBack = false,
  backText = "Back",
  onBack,
  showHome = false,
  rightAction,
}: AppHeaderProps) {
  const router = useRouter();

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(tabs)" as any);
    }
  };

  const handleHome = () => {
    router.replace("/(tabs)" as any);
  };

  const handleProfile = () => {
    router.push("/profile" as any);
  };

  return (
    <View className="mb-4">
      {showBack && (
        <TouchableOpacity
          onPress={handleBack}
          activeOpacity={0.7}
          className="mb-2 flex-row items-center py-1 min-h-[44px] justify-start"
          accessibilityRole="button"
          accessibilityLabel={`Go back to ${backText}`}
        >
          <Text className="text-clinical-teal font-semibold text-sm">
            ← {backText}
          </Text>
        </TouchableOpacity>
      )}

      <View className="flex-row items-center justify-between">
        <View className="flex-1 mr-2">
          <Text className="text-navy text-2xl font-bold tracking-tight">
            {title}
          </Text>
          {subtitle && (
            <Text className="text-slate-body text-xs mt-0.5 leading-4">
              {subtitle}
            </Text>
          )}
        </View>

        <View className="flex-row items-center gap-2">
          {showHome && (
            <>
              <TouchableOpacity
                onPress={handleHome}
                activeOpacity={0.7}
                className="flex-row items-center bg-surface border border-border-subtle px-3 py-1.5 rounded-xl min-h-[44px] min-w-[44px] justify-center"
                accessibilityRole="button"
                accessibilityLabel="Go to Home"
              >
                <IconSymbol name="house.fill" size={15} color="#4EDEA3" />
                <Text className="text-navy text-xs font-semibold ml-1.5">Home</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleProfile}
                activeOpacity={0.7}
                className="flex-row items-center bg-surface border border-border-subtle px-2.5 py-1.5 rounded-xl min-h-[44px] min-w-[44px] justify-center"
                accessibilityRole="button"
                accessibilityLabel="Open Profile and Settings"
              >
                <MaterialIcons name="person" size={18} color="#58B8FF" />
              </TouchableOpacity>
            </>
          )}
          {rightAction && <View>{rightAction}</View>}
        </View>
      </View>
    </View>
  );
}
