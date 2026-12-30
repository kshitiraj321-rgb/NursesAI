# NURSEAI — RELEASE CANDIDATE REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Branch:** `main` | **Source Commit:** `7aa777c483130c6b74713df682b2c71113bf8414`

---

## 1. Phase 1 — Source Verification (`PASS`)

- **Branch:** `main` (synchronized with `origin/main`)
- **HEAD:** `7aa777c` (`docs: add stabilization, readiness, RAG, and certification reports`)
- **Working tree:** Clean (zero uncommitted/untracked files prior to RC report creation)
- **Verified commits included in RC:**
  - `ee06756` — Login password visibility toggle (`app/login.tsx`), strict email regex, Concept 2 **Clinical Shield & AI Spark** icon assets (`#0B1320` adaptive background/splash)
  - `f41987b` — Dark theme tokens, Home default tab, Toolbox warning card AAA contrast fix, `FeedbackBanner.tsx` distractor rendering
  - `51a9ef2` — Hardened RAG persistence, transactional Firestore adapter, AskAI V2 conflict propagation, NORCET 3-distractor schema, PubMed CLI retry/exit codes

---

## 2. Phase 2 — Release Candidate APK (`QUEUED`)

| Field | Value |
|---|---|
| **Build ID** | `72643ec7-af8d-4c7a-89dd-6db81fd8b67a` |
| **Status** | `NEW` (queued on Expo EAS Cloud; typical build time ~20 min) |
| **Platform / Profile** | `ANDROID` / `preview` (`INTERNAL`, `android.buildType: "apk"`) |
| **Source Commit** | `7aa777c483130c6b74713df682b2c71113bf8414` |
| **Package / Version** | `com.kshitij.nurseai` / `1.0.0` (build `1`), Expo SDK `57.0.0` |
| **Fingerprint / Archive** | `7b6a4d1449c095fb74219d2ad0b39c06c301a092` / `18.3 MB` |
| **Keystore** | `Build Credentials uM_4laFWe2 (default)` |
| **Build Logs & Artifact URL** | `https://expo.dev/accounts/kshitij321/projects/NurseAI/builds/72643ec7-af8d-4c7a-89dd-6db81fd8b67a` |
| **EAS Preview Env Vars** | **None configured** (`EXPO_PUBLIC_API_URL` missing on EAS `preview`) |
| **Expiration** | `2027-01-13T19:28:21.205Z` |

**Prior Completed Baseline APK (commit `2d88a0c` — pre-Login/Icon updates):**
- Build ID: `129216a5-1702-4706-8561-c3ddd3858d58` (`FINISHED`, ~19m50s)
- Artifact URL: `https://expo.dev/artifacts/eas/pvvF6g_UFrTlwlnWF3AILYF4hyAr-oqCuVx5QEE_QdI.apk`

---

## 3. Clear Distinction

- **Build Submission:** **VERIFIED** (exit `0`, uploaded `18.3 MB`, Build ID `72643ec7-af8d-4c7a-89dd-6db81fd8b67a`).
- **Build Completion of `72643ec7-...`:** **PENDING** (still running/queued on EAS; check with `npx eas build:view 72643ec7-af8d-4c7a-89dd-6db81fd8b67a`).
- **Physical Android Device Validation:** **NOT VERIFIED** (no `adb` or physical device available locally).
