# NURSEAI — PHASE 5.5: TARGET PRODUCT ARCHITECTURE BLUEPRINT

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Status:** **READY FOR PHASE 5.5 GATE REVIEW** *(before Phase 5.6 implementation)*  
**Grounded In:** Frozen Decisions ADR-001 through ADR-005 & Phase 5.4 Verified Audit

---

## 1. Target Navigation Architecture (ADR-001)

**4-Tab Bottom Bar (`initialRouteName="index"` — Dark Theme):**
1. **`Home`** (`/(tabs)/index`) — Primary landing screen & central student dashboard (canonical Gen 2 readiness meter, daily streak, recommended next action, active mistake review, quick links to AskAI, Daily Topics, Toolbox, and Profile).
2. **`Learn`** (`/(tabs)/learn`) — Knowledge Backbone (`Subject → Topic → Concept → Guided Concept Summary`).
3. **`Practice`** (`/(tabs)/practice`) — Concept-anchored active retrieval (4 modes, Spaced Review, Mistake Bank, Progress).
4. **`Toolbox`** (`/(tabs)/toolbox`) — Deterministic clinical calculators (6) & quick references (4). Strictly isolated from AI/RAG.

**Hidden / Stack Routes (cleanly linked — zero unreachable active screens):**
- `/(tabs)/askai` — Reachable from `Home` and header/contextual actions (clearly scoped as AI assistant).
- `/(tabs)/progress` — Reachable from `Home` Readiness Meter, `Practice`, and `Profile`.
- `/profile` & `/settings` — Reachable from **`AppHeader` Profile icon across all 4 tabs** AND from `Home` avatar (working Sign Out always 1–2 taps away!).
- `/dailytopics` — Reachable from `Home` (calendar / daily focus).
- `/quiz` (Legacy PYQ/AI quiz) & `/notes` (236 notes) — **Preserved untouched** (ADR-004); disposition deferred to Phase 6 content audit.

---

## 2. Target Dark Theme Design System (ADR-002)

Single authoritative palette in **`tailwind.config.js`** matching the approved Stitch obsidian/navy + mint/teal identity:

| Semantic Token | Dark Value | Usage |
|---|---|---|
| `warm-bg` / `stitch-surface` | `#09141E` | Screen canvas (obsidian navy) |
| `surface` / `stitch-surface-container` | `#16212B` | Primary card surface |
| `surface-elevated` / `stitch-surface-high` | `#202B36` | Modals, elevated cards, inputs |
| `border-subtle` / `stitch-outline-variant` | `#2B3B48` | Crisp hairline borders |
| `navy` / `text-primary` | `#E8F0F8` | Primary high-contrast text (WCAG AA on `#09141E` & `#16212B`) |
| `slate-body` / `text-secondary` | `#9FB0C3` | Secondary body text |
| `clinical-pine` / `clinical-teal` | `#10B981` / `#4EDEA3` | Primary brand mint/teal accents |
| `clinical-blue` | `#58B8FF` | Secondary info/link accent |

> Mapping these existing class names directly in `tailwind.config.js` resolves **all 667 silently dropped NativeWind classes in one clean, zero-churn step** — with zero destructive rewrite of JSX! Then every screen gets verified visually on Android in Phase 5.7.

---

## 3. Canonical Data Ownership Matrix (ADR-003 & ADR-004)

| Metric / Entity | Authoritative Source | Displayed On | Legacy Separation |
|---|---|---|---|
| **Questions Attempted / Accuracy** | Gen 2 `practiceRepository.getGlobalMasteryMetrics(uid)` | `Home`, `Progress`, `Profile` | Gen 1 `quizResults` shown **only** in clearly labeled historical view (never mixed) |
| **Concepts Mastered / Improving** | Gen 2 `users/{uid}/mastery` | `Home`, `Progress`, `Profile`, `Concepts` | `topicProgress` remains untouched & unused |
| **Active Mistakes** | Gen 2 `users/{uid}/mistakes` (`status !== "RESOLVED"`) | `Home`, `Practice`, `Mistake Bank`, `Progress`, `Profile` | Gen 1 `mistakeBank` preserved; reachable via labeled `"Legacy Quiz Mistake Review"` link |
| **Daily Progress & Streak** | `users/{uid}/meta/retention` via `data/practice/retention.ts` | `Home` (via `useRetention`), updated by **`practice-session.tsx`**, `quiz.tsx`, `dailytopics.tsx` | Single shared doc |
| **Next Recommended Action** | Gen 2 `practiceRepository.getRecommendedNextAction(uid)` | `Home` hero card & `Practice` | Replaces 3 competing recommenders |
| **AI / RAG** | `backend/askai/knowledgeRetrieval.ts` + `validation.ts` (`APPROVED_PRODUCTION_CORPUS`) | `AskAI` | Zero imports from `mockRetrieval.ts` (ADR-005); calculators independent |

---

## 4. Phase 5.6 Implementation Sequence (Approved Scope Only)
1. **Batch A — Dark Theme Token Fix (`UX-01`, `UX-02`):** Add semantic dark-theme tokens to `tailwind.config.js` and align `app/(tabs)/_layout.tsx` tab bar (`#0F1923` dark surface, `#4EDEA3` active mint).
2. **Batch B — Navigation Coherence (`NAV-01`, `NAV-03`, `NAV-04`, `NAV-06`):** Make `Home` (`index`) the default visible tab (`Home · Learn · Practice · Toolbox`), add Profile button to `AppHeader`, fix `practice-results.tsx` `"Practice Again"` button, add safe back fallback.
3. **Batch C — Canonical Metrics & Retention (`DATA-01`, `DATA-02`, `DATA-03`, `DATA-04`):** Switch `HomeScreen` Readiness Meter strictly to Gen 2 `practiceRepository`, wire `updateRetention()` into `practice-session.tsx`, switch `HomeScreen` to `useRetention` hook, unify recommendation banner on `getRecommendedNextAction()`, and remove `"Phase 4 Ready"` copy (`HomeScreen.tsx:694`).
4. **Batch D — Auth Guard & Boundary Cleanup (`UX-03`, `ARCH-01`):** Move `hasAuthorizedClinicalEvidence` out of `mockRetrieval.ts` into `backend/askai/validation.ts`, and replace bare `return null` auth guards on 5 screens with a shared dark `AuthRequiredState`.
5. **Phase 5.7 Gate:** Full `tsc`, `eslint`, `jest` (8 suites), Firestore Emulator (12 tests), and Android runtime verification.

> **Nothing in Phase 5.6 deletes legacy Notes, PYQ, `topicDetail.tsx`, or any historical Firestore collection.**
