# NURSEAI — PHASE 5.3: RECOMMENDATIONS & PRIORITY REGISTER

**Project:** `E:\NursesAI` | **Date:** 2026-12-30 | **Mode:** Read-only (awaiting product-owner approval before any fix)

| Priority | ID | Issue | Recommended Action | Owner / Risk |
|---|---|---|---|---|
| **P0** | **DATA-01** | `HomeScreen` displays Gen 1 `quizResults` session count (`limit 50`) as `"Questions Attempted"` | Fix label to `"Quizzes Taken"` OR switch the entire Readiness Meter card to canonical Gen 2 `practiceRepository` metrics so attempts, accuracy, and mastered share one denominator | Low risk; high user-trust gain |
| **P0** | **UX-01** | Undefined Tailwind tokens (`clinical-pine`, `clinical-teal`, `clinical-blue`, `warm-bg`, `navy`, `surface`, `border-subtle`, `slate-body`) in `tailwind.config.js` | Add the missing light-first semantic token definitions to `tailwind.config.js` (or map to canonical palette) — **requires visual check on device** | **Product decision** on light-first vs dark Stitch default |
| **P1** | **NAV-01** | `AskAI`, `Profile`, `Settings`, `Sign Out`, and `Daily Topics` unreachable from the 3 visible tabs | Expose a clean Profile/Settings icon in `AppHeader` (on all 3 tabs) and decide tab bar slots (`Home`, `Learn`, `Practice`, `Toolbox`, or `AskAI`?) | **Product decision** on tab bar layout |
| **P1** | **DATA-02** | Gen 2 `app/practice-session.tsx` never updates `meta/retention` | Wire `updateRetention()` into `practice-session.tsx` completion (reusing Phase 1 helper!) so every learning loop counts toward streak & daily goal | Low risk; big coherence win |
| **P1** | **NAV-03** | Ambiguous `/(tabs)` route (`initialRouteName="learn"` vs hidden `index`) | Explicitly route auth & Home links to `"/(tabs)/index"` or `"/(tabs)/learn"` matching the chosen primary landing screen | **Product decision** (`Home` vs `Learn` as default tab) |
| **P1** | **ARCH-01** | `backend/askai/askV2Handler.ts:3` imports `hasAuthorizedClinicalEvidence` from `mockRetrieval.ts` | Move pure predicate into `backend/askai/validation.ts` so production handler has zero imports from mock modules | Zero risk |
| **P1** | **NAV-02** | `app/topicDetail.tsx` orphaned; `app/notes.tsx` (236 notes) unreachable | Surface `notes.tsx` from `Learn` / `Concepts` where subject/topic matches, or formally archive legacy `topicDetail.tsx` | **Product decision** |
| **P2** | **DATA-03** | 3 disconnected recommendation paths (`Home`, `Practice`, `Learn`) | Unify `HomeScreen` hero CTA with `practiceRepository.getRecommendedNextAction()` and real user progress in `Learn` | Medium; depends on P0 decision |
| **P2** | **DATA-04** | Gen 1 `mistakeBank` invisible on Gen 2 screens | Add honest read-only `"Legacy Quiz Mistake Review"` link on `mistake-bank.tsx` / `profile.tsx` routing to `/quiz?type=mistake` (per Phase 5.2) | Low risk |
| **P2** | **UX-03** | 5 screens `return null` on `!userId` | Reuse a shared sign-in prompt component (matching `progress.tsx:12-21`) | Low risk |
| **P2** | **NAV-06** | Unguarded `router.back()` & missing back on `progress.tsx` | Add safe fallback `router.canGoBack() ? router.back() : router.replace("/(tabs)/learn")` | Low risk |
| **P3** | **NAV-04 / UX-04 / Cleanup** | Duplicate `practice-results.tsx` buttons, `"Phase 4 Ready"` copy (`HomeScreen.tsx:694`), `AskAIHeader` a11y labels, unused legacy files (`components/Home/*`, `backend/a.ts`, `b.ts`, `constants/colors.ts`, `theme.ts`, `data/pyq/chunks/fundamentals.json`) | Clean up dead files only after explicit approval; fix `"Practice Again"` to relaunch the same mode/topic | Low risk |

## Product Decisions Requiring Owner Approval Before Implementation
1. **Default landing screen & tab bar:** Should NurseAI open to **`Home`**, **`Learn`**, or a 4-tab bar (`Home · Learn · Practice · Toolbox`)?
2. **Primary visual theme:** Confirm **light-first clinical pine/white** (defining the missing Tailwind tokens) vs. **dark Stitch navy/mint** across all screens.
3. **Role of legacy `notes.tsx` (236 notes) & `quiz.tsx`:** Keep as active Exam/PYQ/Notes features wired into `Learn`/`Practice`, or archive?
4. **Readiness Meter metrics:** Switch `HomeScreen` strictly to Gen 2 `practiceRepository` metrics, or display clearly labeled **PYQ Quiz History** vs. **Concept Practice** cards?
