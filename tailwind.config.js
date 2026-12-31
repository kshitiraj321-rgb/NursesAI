/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      fontFamily: {
        // Core Typography System
        sans: ['Montserrat_400Regular', 'sans-serif'],
        medium: ['Montserrat_500Medium', 'sans-serif'],
        semibold: ['Montserrat_600SemiBold', 'sans-serif'],
        bold: ['Montserrat_700Bold', 'sans-serif'],
        // Editorial/Header Typography
        serif: ['PlayfairDisplay_400Regular', 'serif'],
        'serif-medium': ['PlayfairDisplay_500Medium', 'serif'],
        'serif-semibold': ['PlayfairDisplay_600SemiBold', 'serif'],
        'serif-bold': ['PlayfairDisplay_700Bold', 'serif'],
      },
      colors: {
        // ─── Semantic Dark-Theme Aliases (ADR-002: Frozen Dark Direction) ──
        // Resolves 667 previously undefined NativeWind class usages consistently.
        "warm-bg": "#09141E",
        "surface": "#16212B",
        "border-subtle": "#2B3B48",
        "navy": "#E8F0F8",
        "slate-body": "#9FB0C3",
        "muted": "#7C90A6",
        "clinical-pine": "#10B981",
        "clinical-teal": "#4EDEA3",
        "clinical-teal-pressed": "#34D399",
        "clinical-blue": "#58B8FF",
        "clinical-blue-pressed": "#3AA6F5",
        "clinical-blue-light": "#102A3D",
        "clinical-blue-border": "#1F4F73",
        "surface-cream": "#09141E",
        "surface-charcoal": "#09141E",
        "clinical-teal-light": "#0F2A26",
        "clinical-teal-border": "#1F5C4A",
        "clinical-pine-light": "#0D2620",
        "clinical-pine-border": "#1B5240",

        // ─── NurseAI Semantic Design Tokens (Dark Primary) ──────────────
        // Surfaces
        "surface-base": "#091A20",
        "surface-card": "#1A2436",
        "surface-elevated": "#233044",
        // Accents
        "accent-primary": "#86EFAC",
        "accent-urgent": "#D96C5B",
        "accent-warning": "#E5B25D",
        // Text
        "text-primary": "#FFFFFF",
        "text-secondary": "#94A3B8",
        "text-inverse": "#091A20",

        // ─── Stitch Clinical Mint & Deep Slate Mobile Tokens ──────────────
        "stitch-surface": "#09141E",
        "stitch-surface-container": "#16212B",
        "stitch-surface-low": "#121D27",
        "stitch-surface-lowest": "#050F19",
        "stitch-surface-high": "#202B36",
        "stitch-surface-highest": "#2B3641",
        "stitch-surface-bright": "#2F3A45",
        "stitch-primary": "#4EDEA3",
        "stitch-primary-container": "#10B981",
        "stitch-on-primary-container": "#00422B",
        "stitch-secondary": "#89CEFF",
        "stitch-secondary-container": "#00A2E6",
        "stitch-tertiary": "#C0C1FF",
        "stitch-error": "#FFB4AB",
        "stitch-error-container": "#93000A",
        "stitch-on-surface": "#D8E4F2",
        "stitch-on-surface-variant": "#BBCABF",
        "stitch-outline": "#86948A",
        "stitch-outline-variant": "#3C4A42",
      },
    },
  },
  plugins: [],
}
