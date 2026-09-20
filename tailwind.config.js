/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
  presets: [require("nativewind/preset")],
  theme: {
    extend: {
      fontFamily: {
        // Core Typography System (Slice 1)
        sans: ['Montserrat_400Regular', 'sans-serif'],
        medium: ['Montserrat_500Medium', 'sans-serif'],
        semibold: ['Montserrat_600SemiBold', 'sans-serif'],
        bold: ['Montserrat_700Bold', 'sans-serif'],
        // Editorial/Header Typography (Slice 1)
        serif: ['PlayfairDisplay_400Regular', 'serif'],
        'serif-medium': ['PlayfairDisplay_500Medium', 'serif'],
        'serif-semibold': ['PlayfairDisplay_600SemiBold', 'serif'],
        'serif-bold': ['PlayfairDisplay_700Bold', 'serif'],

        // Legacy
        inter: ['Inter_400Regular', 'sans-serif'],
      },
      colors: {
        // ─── NurseAI Semantic Design Tokens (Slice 1) ──────────────
        /** Core Backgrounds */
        "surface-charcoal": "#212121",
        "surface-cream": "#F5F5F5",
        "surface-paper": "#FFFFFF",

        /** Semantic Learning States */
        "state-learning": "#005A6F",
        "state-practice": "#E76F51",
        "state-review": "#D4AF37",
        "state-mastery": "#1A7F85",
        "state-clinical": "#64748B",

        /** Status */
        "status-mistake": "#E11D48",
        "status-verified": "#9ACD9A",
        "status-warning": "#F4C542",

        // ─── Legacy Clinical Serenity Tokens ─────────────────────────────
        "warm-bg": "#FAF9F6",
        "surface": "#FFFFFF",
        "navy": "#1E293B",
        "slate-body": "#64748B",
        "muted": "#94A3B8",
        "border-subtle": "#E5E9F0",
        "border-active": "#99F6E4",
        "clinical-pine": {
          DEFAULT: "#134E4A",
          pressed: "#0F3D3A",
          light: "#F0FDF4",
          border: "#86EFAC",
        },
        "clinical-teal": {
          DEFAULT: "#0D9488",
          pressed: "#0F766E",
          light: "#F0FDFA",
          border: "#99F6E4",
        },
      },
    },
  },
  plugins: [],
}
