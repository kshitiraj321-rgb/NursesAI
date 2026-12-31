# NURSEAI — DEFECT REGISTER

**Date:** 2026-12-31 | **Baseline:** `86b1663`

## Resolved in QA Defect-Fix Wave (All CRITICAL / HIGH / Key MEDIUM)
| ID | Severity | File(s) | Defect | Status |
|---|---|---|---|---|
| `QA-01` | CRITICAL | `components/ui/PrimaryButton.tsx` | `variant="white"` rendered `#E8F0F8` on `#FFFFFF` (`1.15:1`) | **FIXED & VERIFIED** |
| `QA-02` | CRITICAL | `components/AskAI/AskAIHeader.tsx` | Back icon `#0F172A` on dark (`1.04:1`), `32×32pt` target, missing a11y props | **FIXED & VERIFIED** |
| `QA-03` | HIGH | `components/ui/PrimaryButton.tsx` | `emerald` (`2.54:1`), `rose` (`3.67:1`), `outline` spinner (`1.27:1`), disabled text (`1.79:1`) | **FIXED & VERIFIED** |
| `QA-04` | HIGH | `app/mock-exam.tsx`, `miaa2-security-and-mock-audit.test.ts` | Expired recovered exam bypassed `finalizeSubmission` (dropped attempts & history) | **FIXED & VERIFIED** |
| `QA-05` | HIGH | `app/quiz.tsx`, `app/dailytopics.tsx` | Swallowed `saveResult` errors; hardcoded `score >= 4` celebration; `quizNotice` cleared on parse throw | **FIXED & VERIFIED** |
| `QA-06` | HIGH | `backend/server.js` | Ungrounded legacy `POST /ask` still live despite 0 callers | **FIXED (`410 Gone`)** |
| `QA-07` | MEDIUM | `app/mock-exam.tsx:86` | `react-hooks/set-state-in-effect` ESLint error | **FIXED & VERIFIED** |
| `QA-08` | MEDIUM | `components/AskAI/ChatBubbleV2.tsx`, `app/profile.tsx` | Safety refusal (`3.96:1`) & UID snippet (`3.43:1`) below `4.5:1` | **FIXED & VERIFIED** |
| `QA-09` | MEDIUM | `app/(tabs)/practice.tsx`, `app/practice-session.tsx` | `"Checking..."` pill on `ERROR`; missing `adaptive`/`spaced_review` scope | **FIXED & VERIFIED** |
| `QA-10` | MEDIUM | `components/Shared/QuizView.tsx` | Hidden result text on non-PYQ modes (color-only correctness) | **FIXED & VERIFIED** |
| `QA-11` | MEDIUM | `app/mistake-detail.tsx`, `app/(tabs)/progress.tsx` | Missing `usePracticeStoreVersion()`; incomplete empty-state guard | **FIXED & VERIFIED** |
| `QA-12` | MEDIUM | `app/dailytopics.tsx` | `markComplete` returned `true` when signed out; dead unreachable JSX | **FIXED & VERIFIED** |
| `QA-13` | MEDIUM | `backend/askai/askV2Handler.ts`, `backend/review/reviewHandler.ts` | Unvalidated `mode`, uncapped `contextSizeTokens`, unvalidated `status`/`itemType` | **FIXED & VERIFIED** |
| `QA-14` | LOW | `app/toolbox/dosage.tsx`, `bmi.tsx`, `fluid-balance.tsx` | Stale high-alert result kept after input/unit edit | **FIXED & VERIFIED** |
| `QA-15` | LOW | `app/toolbox/professional-hub.tsx` | Previous account `reviewedIds` kept when switching to user with empty storage | **FIXED & VERIFIED** |
| `QA-16` | LOW | `utils/api/clinicalReview.ts`, `context/IntelligenceContext.tsx` | Direct `${API_BASE_URL}` concat; malformed `quizResults` fabricated `total = 10` | **FIXED & VERIFIED** |

## Open / Deferred / Owner-Gated Items
- `QA-OPEN-01` (LOW): 5 pre-existing `import/first` warnings in `__tests__/phase1-data-architecture.test.ts`.
- `QA-OPEN-02` (LOW): `eslint.config.js:8` missing `android/*` ignore; `backend/a.ts`/`b.ts` stray files.
- `QA-OPEN-03` (MEDIUM, owner-gated): Gen 1 `firestore.rules` field/size validation.
- External blockers: `B-007` (`@testing-library/react-native`), `B-008` (staging Firebase & Java emulator), `B-009` (physical Android `adb`), `B-010` (human clinical review), `TD-M10-01` (Upstash Redis), production release keystore (`android/app/build.gradle:115`).
