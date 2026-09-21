/**
 * NurseAI Design System — Color Palette
 *
 * Semantic token source of truth for the entire application.
 * Dark mode is the primary theme. Light mode is the alternate.
 */

export const colors = {
  dark: {
    surface: {
      base: "#091A20", // Deep Charcoal
      card: "#1A2436", // Dark Slate
      elevated: "#233044", // Lighter Slate (AskAI Window)
    },
    accent: {
      primary: "#86EFAC", // Sage Green
      urgent: "#D96C5B", // Terracotta
      warning: "#E5B25D", // Gold
    },
    text: {
      primary: "#FFFFFF",
      secondary: "#94A3B8", // Muted Slate
      inverse: "#091A20", // Charcoal (for text on primary buttons)
    }
  },
  light: {
    surface: {
      base: "#F8F9FA", // Soft Cream
      card: "#FFFFFF", // Crisp White
      elevated: "#FFFFFF",
    },
    accent: {
      primary: "#2A5934", // Forest Green
      urgent: "#C85A48", // Rust
      warning: "#D49A45", // Mustard
    },
    text: {
      primary: "#091A20", // Charcoal
      secondary: "#64748B", // Slate
      inverse: "#FFFFFF",
    }
  }
};
