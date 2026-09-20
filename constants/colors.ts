/**
 * NurseAI Design System — Color Palette
 *
 * Semantic token source of truth for the entire application.
 *
 * USAGE RULES:
 * - Import from this file for any inline style={} usage.
 * - Prefer NativeWind semantic utility classes (defined in tailwind.config.js)
 *   over raw hex values in className strings.
 * - Light mode is the default (base). Dark mode is supported via dark: modifiers.
 * - Do NOT scatter raw hex literals throughout application code.
 */

export const colors = {
  // ─── Base Surfaces (Slice 1) ─────────────────────────────────────────
  base: {
    charcoal: "#212121",
    cream: "#F5F5F5",
    paper: "#FFFFFF",
  },

  // ─── Semantic Learning States (Slice 1) ─────────────────────────────
  state: {
    learning: "#005A6F", // Deep Teal
    practice: "#E76F51", // Terracotta
    mistake: "#E11D48",  // Muted Red
    review: "#D4AF37",   // Bronze/Gold
    mastery: "#1A7F85",  // Teal variant
    clinical: "#64748B", // Slate
    verified: "#9ACD9A", // Warm Sage Green
  },

  // ─── Status Colors (Slice 1) ─────────────────────────────────────────
  status: {
    warning: "#F4C542",
    danger: "#E11D48",
    disabled: "#94A3B8",
  },

  // ─── Legacy Light Theme Semantic Tokens ──────────────────────────────────────────
  light: {
    bg: "#FAF9F6",
    surface: "#FFFFFF",
    textPrimary: "#1E293B",
    textSecondary: "#64748B",
    textMuted: "#94A3B8",
    border: "#E5E9F0",
    borderInteractive: "#99F6E4",
  },

  // ─── Legacy Dark Theme Semantic Tokens ────────────────────────────────────────────
  dark: {
    bg: "#0A0F1C",
    surface: "#1E293B",
    textPrimary: "#F8FAFC",
    textSecondary: "#94A3B8",
    textMuted: "#64748B",
    border: "#334155",
    borderInteractive: "#0D9488",
  },

  // ─── Legacy Brand Palette ─────────────────────────────────────────────────────────
  brand: {
    primary: "#134E4A",
    primaryPressed: "#0F3D3A",
    secondary: "#0D9488",
    secondaryPressed: "#0F766E",
  },

  // ─── Legacy Semantic / Status Colors ──────────────────────────────────────────────
  semantic: {
    success: "#10B981",
    successBg: "#ECFDF5",
    successBorder: "#A7F3D0",
    warning: "#F59E0B",
    warningBg: "#FFFBEB",
    warningBorder: "#FDE68A",
    error: "#E11D48",
    errorBg: "#FFF1F2",
    errorBorder: "#FECACA",
    info: "#0D9488",
    infoBg: "#F0FDFA",
    infoBorder: "#99F6E4",
  },

  // ─── Legacy Namespaces (deprecated) ─────────────
  bg: {
    base: "#0F172A",
    surface: "#1E293B",
    elevated: "#1E293B",
    glass: "rgba(255, 255, 255, 0.05)",
    glassDark: "rgba(15, 23, 42, 0.85)",
  },
  text: {
    primary: "#F8FAFC",
    secondary: "#94A3B8",
    tertiary: "#64748B",
    inverse: "#0F172A",
  },
  border: {
    subtle: "#334155",
    active: "#2563EB",
    success: "#10B981",
    error: "#EF4444",
    ai: "#0EA5E9",
  },
};
