/**
 * NurseAI UI Primitive — GlassCard (now: Card)
 *
 * Clean surface card. Moved away from dark/glass visual treatment to:
 * - white surface
 * - subtle #E5E9F0-style border
 * - minimal neutral shadow
 * - moderate 12px radius
 *
 * Variant matrix:
 *   default     — white surface, subtle border, card shadow
 *   elevated    — white surface, stronger shadow
 *   interactive — light blue tint, interactive border
 *   accent      — light blue fill, blue border (use very sparingly)
 *
 * File name retained as GlassCard.tsx to preserve all existing imports.
 * Dark mode support retained via dark: modifiers.
 */

import React from "react";
import { View, type ViewStyle } from "react-native";
import { AnimatedPressable } from "./AnimatedPressable";
import { shadows } from "../../constants/shadows";

interface GlassCardProps {
  children: React.ReactNode;
  onPress?: () => void;
  variant?: "default" | "elevated" | "interactive" | "accent";
  className?: string;
  style?: ViewStyle;
}

export function GlassCard({
  children,
  onPress,
  variant = "default",
  style,
  className = "",
}: GlassCardProps) {
  const getVariantClass = () => {
    switch (variant) {
      case "elevated":
        return "bg-surface border-border-subtle";
      case "interactive":
        return "bg-clinical-teal-light border-clinical-teal-border";
      case "accent":
        return "bg-clinical-pine-light border-clinical-pine-border";
      default:
        return "bg-surface border-border-subtle";
    }
  };

  const cardContent = (
    <View
      className={`p-5 rounded-[24px] border ${getVariantClass()} ${className}`}
      style={[variant === "elevated" ? shadows.md : shadows.card, style]}
    >
      {children}
    </View>
  );

  if (onPress) {
    return (
      <AnimatedPressable onPress={onPress} activeScale={0.98} className="mb-3">
        {cardContent}
      </AnimatedPressable>
    );
  }

  return <View className="mb-3">{cardContent}</View>;
}
