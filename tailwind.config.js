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
      },
    },
  },
  plugins: [],
}
