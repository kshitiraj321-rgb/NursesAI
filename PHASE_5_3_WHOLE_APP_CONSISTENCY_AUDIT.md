# NURSEAI — PHASE 5.3: WHOLE-APP CONSISTENCY & PRODUCT COHERENCE AUDIT

**Project:** `E:\NursesAI`  
**Audit Type:** Strictly read-only product, UX, architecture, data, and codebase audit  
**Date:** 2026-12-30  
**Final Verdict:** **`STRUCTURAL INCONSISTENCY`**

> Multiple individual subsystems (Gen 2 `practiceRepository`/`masteryEngine`, Toolbox calculators, hardened `firestore.rules`, and Express V2 validation) are technically well built and tested. However, **overlapping responsibilities, contradictory metric definitions, undefined Tailwind tokens, hidden primary features, and orphaned screens** currently prevent NurseAI from operating as one coherent student product.

---

## Companion Deliverables
1. [PHASE_5_3_FEATURE_OVERLAP_MATRIX.md](file:///e:/NursesAI/PHASE_5_3_FEATURE_OVERLAP_MATRIX.md)
2. [PHASE_5_3_NAVIGATION_AND_USER_JOURNEY_MAP.md](file:///e:/NursesAI/PHASE_5_3_NAVIGATION_AND_USER_JOURNEY_MAP.md)
3. [PHASE_5_3_DATA_SOURCE_CONSISTENCY_MAP.md](file:///e:/NursesAI/PHASE_5_3_DATA_SOURCE_CONSISTENCY_MAP.md)
4. [PHASE_5_3_RECOMMENDATIONS_AND_PRIORITY_REGISTER.md](file:///e:/NursesAI/PHASE_5_3_RECOMMENDATIONS_AND_PRIORITY_REGISTER.md)

---

## 1. Executive Summary — Top Confirmed Findings

| ID | Severity | Classification | File(s) & Line(s) | Summary |
|---|---|---|---|---|
| **DATA-01** | **Critical** | Genuine defect | `context/IntelligenceContext.tsx:72,110`, `components/Home/HomeScreen.tsx:535-539` | `IntelligenceContext.totalAttempts` equals `snapshot.size` (number of **quiz sessions**, capped at `limit(50)`), yet `HomeScreen` displays it as **`"Questions Attempted"`** next to Gen 2 `masteryStore` counts. `progress.tsx` counts **individual question attempts**. |
| **UX-01** | **Critical** | Genuine defect | `tailwind.config.js:1-58` | `tailwind.config.js` defines `surface-base`, `surface-card`, `accent-primary`, and `stitch-*`, **NOT** `clinical-pine`, `clinical-teal`, `clinical-blue`, `warm-bg`, `navy`, `surface`, `border-subtle`, or `slate-body` — yet active screens rely on those undefined tokens (silently dropped by NativeWind). |
| **NAV-01** | **High** | UX inconsistency / Missing entry points | `app/(tabs)/_layout.tsx:17-100` | `AskAI`, `Daily Topics`, `Profile`, `Settings`, `Sign Out`, and `quiz.tsx` have **zero entry points** from the 3 visible tabs (`Learn`, `Practice`, `Toolbox`) — reachable only via the small `Home` pill. |
| **NAV-02** | **High** | Architectural debt | `app/topicDetail.tsx`, `app/notes.tsx:152` | `topicDetail.tsx` has **0 incoming links** (orphaned), making `notes.tsx` (236 quick-learn notes!) effectively unreachable from the live app. |
| **NAV-03** | **High** | Genuine defect | `app/(tabs)/_layout.tsx:17,75-80`, `app/_layout.tsx:48`, `app/login.tsx:62,83` | `initialRouteName="learn"` conflicts with hidden `index` (`href: null`) and `router.replace("/(tabs)")` calls. |
| **DATA-02** | **High** | Missing functionality | `app/practice-session.tsx` | **Canonical Gen 2 practice sessions NEVER update `meta/retention`.** Only legacy Gen 1 `quiz.tsx` and `dailytopics.tsx` increment daily progress and streaks. |
| **DATA-03** | **High** | Architectural debt | `HomeScreen.tsx:179`, `practice.tsx:92`, `learn.tsx:23-32` | Three disconnected recommendation paths: Gen 1 `IntelligenceContext`, Gen 2 `getRecommendedNextAction()`, and hardcoded `subjects[0]/topics[0]/concepts[0]`. |
| **DATA-04** | **High** | Unnecessary duplication | `app/quiz.tsx:118,229,261`, `data/practice/repository.ts:160,365` | Split-brain mistakes (`mistakeBank` vs `mistakes`) — neither syncs with the other; Gen 2 screens show `0` for legacy Gen 1 mistakes. |
| **ARCH-01** | **High** | Architectural debt | `backend/askai/askV2Handler.ts:3` | Production V2 handler still imports `hasAuthorizedClinicalEvidence` from test-only `mockRetrieval.ts`. |
| **UX-02** | **Medium** | UX inconsistency | `components/Home/HomeScreen.tsx`, `app/practice.tsx`, `app/(tabs)/askai.tsx`, `app/notes.tsx`, `app/toolbox/_layout.tsx` | Dark obsidian Stitch `HomeScreen` vs light-first tabs vs dark `QuizView` embedded inside light parents. |
| **UX-03** | **Medium** | Genuine defect | `practice.tsx:58`, `concepts.tsx:27`, `mistake-bank.tsx:15`, `mistake-detail.tsx:16`, `practice-session.tsx:78` | 5 routes silently `return null` when `!userId` (instead of rendering a sign-in prompt like `progress.tsx:12-21`). |
| **NAV-04** | **Low** | Genuine defect | `app/practice-results.tsx:159-168` | `"Practice Again"` and `"Return to Practice Hub"` trigger the exact same `router.replace("/(tabs)/practice")`. |
| **UX-04** | **Low** | UX inconsistency | `components/Home/HomeScreen.tsx:694` | Displays cosmetic leftover `"Phase 4 Ready"` when `masteryMetrics.improving === 0`. |

*(Every finding above is **CONFIRMED** via direct source inspection in Phase 5.3. No runtime screenshot/device audit was run in this phase.)*

---

## 2. Complete Screen & Feature Inventory
- **Visible tabs (3):** `learn.tsx`, `practice.tsx`, `toolbox.tsx`
- **Hidden tabs (`href: null`, 3):** `index.tsx` (`HomeScreen.tsx`), `askai.tsx`, `progress.tsx`
- **Stack / modal screens (13):** `login.tsx`, `profile.tsx`, `settings.tsx`, `topics.tsx`, `concepts.tsx`, `concept-detail.tsx`, `practice-session.tsx`, `practice-results.tsx`, `mistake-bank.tsx`, `mistake-detail.tsx`, `dailytopics.tsx`, `quiz.tsx`, `topicDetail.tsx` *(orphaned)*, `notes.tsx` *(unreachable)*
- **Toolbox sub-routes (10):** 6 deterministic calculators (`iv-drip-rate`, `ml-per-hour`, `drops-per-min`, `temperature`, `weight`, `unit-conversion`) + 4 static references (`vital-signs`, `gcs`, `avpu`, `pain-scales`)

---

## 3. 10-Point Cross-Feature Coherence Summary
| # | Question | Result |
|---|---|---|
| 1 | Can a new student understand where to start? | **PARTIAL** — Lands on `Learn`, where "Continue Learning" is hardcoded to `subjects[0]/topics[0]/concepts[0]`. |
| 2 | Is it clear where to learn a concept? | **PASS** — `Learn → Topics → Concepts → Concept Detail` is clean and structured. |
| 3 | Is it clear where to practise and test knowledge? | **PARTIAL** — `Practice` tab is clear, but `quiz.tsx` & `dailytopics.tsx` live separately behind `Home`. |
| 4 | Is mistake review logically connected to practice? | **PARTIAL** — Gen 2 `mistakes` integrates smoothly with `Practice`; Gen 1 `mistakeBank` is completely isolated. |
| 5 | Does progress reflect actual learning activity? | **FAIL** — `HomeScreen` mislabels session count as questions; Gen 2 practice doesn't update streaks/daily goal. |
| 6 | Does Home provide meaningful direction without duplicating other sections? | **PARTIAL** — Rich command center, but mixes Gen 1/Gen 2 metrics and duplicates Learn/Practice CTAs. |
| 7 | Does AskAI have a clearly defined role? | **PARTIAL** — Well isolated conceptually, but hidden from tabs and V2 corpus is currently empty (`SAFETY_REFUSAL` on quiz/clinicalReference). |
| 8 | Does Toolbox remain distinct from learning and conversational AI? | **PASS** — Cleanest module in NurseAI; purely deterministic with clear disclaimers. |
| 9 | Are Profile and Settings logically separated? | **PASS** — Clear separation, though reachable only via `Home` avatar. |
| 10 | Can a returning student understand their historical learning data? | **FAIL** — Legacy `mistakeBank` and `topicProgress` are invisible on Gen 2 screens; `attempts` are write-only. |

---

## 4. Approval Boundary & Next Steps
No code, rules, schemas, or files were modified. See [PHASE_5_3_RECOMMENDATIONS_AND_PRIORITY_REGISTER.md](file:///e:/NursesAI/PHASE_5_3_RECOMMENDATIONS_AND_PRIORITY_REGISTER.md) for the sequenced, product-owner-gated remediation plan.
