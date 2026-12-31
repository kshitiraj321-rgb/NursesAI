/**
 * NurseAI UI Primitive — PrimaryButton
 *
 * High-contrast primary action button with tactile press feedback, loading state, and disabled state.
 *
 * Accent philosophy: blue is reserved for primary actions, not overused.
 * Variant matrix:
 *   primary  — clinical mint (#4EDEA3) with dark ink (#09141E) for WCAG AA+ contrast
 *   emerald  — success green — confirm / positive outcome
 *   rose     — error red — destructive / mistake review
 *   purple   — mapped to primary (clinical mint) to avoid gaming aesthetic
 */

import React from "react";
import { Text, ActivityIndicator } from "react-native";
import { AnimatedPressable } from "./AnimatedPressable";

interface PrimaryButtonProps {
  label: string;
  onPress: () => void;
  variant?: "primary" | "emerald" | "purple" | "rose" | "white" | "outline";
  loading?: boolean;
  disabled?: boolean;
  icon?: string;
}

export function PrimaryButton({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  icon,
}: PrimaryButtonProps) {
  const getVariantStyle = () => {
    if (disabled) return "bg-slate-700 opacity-70";
    switch (variant) {
      case "emerald":
        return "bg-emerald-500 active:bg-emerald-600";
      case "rose":
        return "bg-[#BE123C] active:bg-[#9F1239]";
      case "white":
        return "bg-white active:bg-slate-50";
      case "outline":
        return "bg-transparent border border-border-subtle dark:border-slate-600 active:bg-slate-100 dark:active:bg-slate-800";
      case "purple":
      case "primary":
      default:
        return "bg-clinical-teal active:bg-clinical-teal-pressed";
    }
  };

  const getTextColor = () => {
    if (disabled) return "text-[#CBD5E1]";
    if (variant === "white") return "text-[#09141E]";
    if (variant === "outline") return "text-navy dark:text-slate-100";
    if (variant === "primary" || variant === "purple" || variant === "emerald") {
      return "text-[#09141E]";
    }
    return "text-white";
  };

  const getSpinnerColor = () => {
    if (variant === "outline") return "#E8F0F8";
    if (
      variant === "white" ||
      variant === "primary" ||
      variant === "purple" ||
      variant === "emerald"
    ) {
      return "#09141E";
    }
    return "#FFFFFF";
  };

  return (
    <AnimatedPressable
      onPress={onPress}
      disabled={disabled || loading}
      activeScale={0.98}
      className={`p-4 rounded-full items-center flex-row justify-center min-h-[54px] ${getVariantStyle()}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || loading }}
    >
      {loading ? (
        <ActivityIndicator color={getSpinnerColor()} size="small" />
      ) : (
        <>
          {icon && <Text className="mr-2 text-base">{icon}</Text>}
          <Text className={`font-bold text-[15px] tracking-wide font-sans ${getTextColor()}`}>
            {label}
          </Text>
        </>
      )}
    </AnimatedPressable>
  );
}
