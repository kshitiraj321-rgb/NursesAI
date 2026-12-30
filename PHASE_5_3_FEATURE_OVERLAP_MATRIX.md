# NURSEAI — PHASE 5.3: FEATURE OVERLAP & DUPLICATION MATRIX

**Project:** `E:\NursesAI` | **Date:** 2026-12-30 | **Mode:** Read-only

## 1. Feature Responsibility & Overlap Matrix

| Feature Area | Gen 1 / Legacy Surface | Gen 2 / Canonical Surface | Overlap Type | Verdict |
|---|---|---|---|---|
| **Topic Browsing & Notes** | `app/topicDetail.tsx` (orphaned) → `app/notes.tsx` (236 notes) | `app/(tabs)/learn.tsx` → `topics.tsx` → `concepts.tsx` → `concept-detail.tsx` (64 topics, 128 concepts) | Competing flows (Gen 1 orphaned) | **Product decision:** rescue `notes.tsx` into `concepts.tsx` or formally archive |
| **MCQ & Active Retrieval** | `app/quiz.tsx` + `components/Shared/QuizView.tsx` (PYQ / AI quiz) | `app/practice-session.tsx` + `components/practice/*` (4 concept modes) | Overlapping quiz engines with separate persistence | **Legitimate distinction if labeled** (PYQ Exam Mode vs Concept Practice), must share streak/retention |
| **Mistake Review** | `users/{uid}/mistakeBank` (question-hash boolean, 1 correct clears) | `users/{uid}/mistakes` (concept-anchored, 2 consecutive correct resolves) | Split-brain persistence | **Unnecessary duplication for users**; keep read-only compatibility per Phase 5.2 |
| **Progress & Mastery** | `users/{uid}/topicProgress` (0 readers) + `quizResults` (`IntelligenceContext`) | `users/{uid}/mastery` (`practiceRepository`) | Duplicate progress stores | **Architectural debt** (`topicProgress` is write-only) |
| **Recommendations** | `IntelligenceContext.recommendedTopic` (used by `HomeScreen`) | `practiceRepository.getRecommendedNextAction()` (used by `practice.tsx`) + hardcoded `subjects[0]` (used by `learn.tsx`) | 3 independent recommenders | **Unnecessary duplication** |
| **AI Chat Rendering** | `components/AskAI/ChatBubble.tsx` | `components/AskAI/ChatBubbleV2.tsx` | Legacy vs V2 bubble | **Legitimate compatibility** while legacy `/ask` fallback messages exist |
| **Clinical Calculators** | — | `app/toolbox/*` + `utils/calculators/*` | None | **Clean separation — keep as-is** |
| **Profile & Settings** | — | `app/profile.tsx` & `app/settings.tsx` | None | **Clean separation — needs tab entry point** |

---

## 2. Verified Unused / Dead / Stray Files (Zero Production Imports)

*(Verified via `git grep` + direct scan of untracked files; excludes `.md` docs.)*

| File Path | Prod Imports | Test Imports | Classification |
|---|---|---|---|
| `components/Home/AskAIFAB.tsx` | 0 | 0 | Unused legacy component |
| `components/Home/DailyFocusCard.tsx` | 0 | 0 | Unused legacy component |
| `components/Home/HomeHeader.tsx` | 0 | 0 | Unused legacy component |
| `components/Home/ProgressCard.tsx` | 0 | 0 | Unused legacy component |
| `components/Home/QuickActions.tsx` | 0 | 0 | Unused legacy component |
| `components/Home/ToolboxWidget.tsx` | 0 | 0 | Unused legacy component |
| `components/HomeScreen.tsx` | 0 | 0 | Duplicate barrel shim (untracked) |
| `components/learn/ConceptCard.tsx` | 0 | 0 | Unused component |
| `components/learn/SubjectCard.tsx` | 0 | 0 | Unused component |
| `components/learn/TopicListItem.tsx` | 0 | 0 | Unused component |
| `constants/colors.ts` | 0 | 0 | Unused theme file |
| `constants/theme.ts` | 0 | 0 | Unused Expo starter theme |
| `hooks/useIntelligence.ts` | 0 | 0 | Unused wrapper hook |
| `hooks/useRetention.ts` | 0 | 0 | Unused hook (`HomeScreen` reads inline instead) |
| `hooks/use-color-scheme.ts` / `.web.ts` | 0 | 0 | Unused template hooks |
| `data/pyqData.json` | 0 | 0 | Unused legacy monolithic dump |
| `data/pyq/chunks/fundamentals.json` | 0 | 0 | Duplicate of `fundamentals-of-nursing.json` |
| `backend/a.ts` / `backend/b.ts` | 1 (internal) / 0 | 0 | Stray scratch files |
| `data/pyq/chunks/pharmacology.json` | 1 (dead loader) | 0 | 0 safe records; omitted from `manifest.json` |
| `backend/askai/mockRetrieval.ts` | **1 (`askV2Handler.ts:3`)** | 1 | **Prod → test fixture violation (move predicate to `validation.ts`)** |
