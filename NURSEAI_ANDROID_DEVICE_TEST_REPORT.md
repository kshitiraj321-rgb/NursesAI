# NURSEAI — ANDROID DEVICE TEST REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **RC Build ID:** `72643ec7-af8d-4c7a-89dd-6db81fd8b67a` (`7aa777c`)

**Overall Device Validation Status:** **`NOT VERIFIED — NO PHYSICAL DEVICE / ADB AVAILABLE LOCALLY`**

---

## 1. Environment Check

- `Get-Command adb`: exit `1` (not installed locally).
- No Android emulator / AVD or USB-connected device available in this environment.
- No device test results have been fabricated.

---

## 2. Exact Installation Instructions (Once EAS Build Finishes)

1. Check completion:
   ```bash
   npx eas build:view 72643ec7-af8d-4c7a-89dd-6db81fd8b67a
   ```
2. Open the finished APK URL (or the Expo dashboard link below) on your Android device:
   `https://expo.dev/accounts/kshitij321/projects/NurseAI/builds/72643ec7-af8d-4c7a-89dd-6db81fd8b67a`
3. Allow **Install unknown apps** for your browser when prompted and install `com.kshitij.nurseai`.
4. Confirm the launcher shows the **Clinical Shield & AI Spark** icon seamlessly on obsidian-navy `#0B1320` (no white border, clean circle/squircle mask).

---

## 3. Manual QA Checklist (All Currently `NOT VERIFIED`)

- [ ] Launcher icon, adaptive mask & dark splash screen (`#0B1320`)
- [ ] Registration & sign-in flow (`app/login.tsx`)
- [ ] Password visibility toggle (`eye-outline` ↔ `eye-off-outline`, masked by default)
- [ ] Strict email validation & error/success banner readability
- [ ] Home dashboard (real user name, canonical Gen 2 Readiness Meter, Mistake Bank count, streak)
- [ ] Learn tab & Daily Topics navigation
- [ ] Practice session — correct & incorrect answers, `FeedbackBanner.tsx` rationale & optional distractor explanations
- [ ] Mistake Bank capture & review flow
- [ ] Progress & mastery metrics consistency
- [ ] Toolbox calculators & **Clinical Safety & Warnings** dark-amber contrast legibility
- [ ] AskAI (verify graceful message when `EXPO_PUBLIC_API_URL` is unset or staging backend is live)
- [ ] Profile & Settings screens
- [ ] Logout & session restoration on app relaunch
- [ ] Loading, empty, error & airplane-mode offline states
