# NURSEAI — PHASE 5.3: DATA SOURCE CONSISTENCY MAP

**Project:** `E:\NursesAI` | **Date:** 2026-12-30 | **Mode:** Read-only

| Displayed Metric / Status | Screen(s) | Exact Source | Actual Meaning | Consistent? |
|---|---|---|---|---|
| **"Questions Attempted"** | `HomeScreen.tsx:535-539` | `IntelligenceContext.totalAttempts` (`snapshot.size`, `limit(50)`) | **Quiz SESSIONS count (Gen 1, capped at 50)** | **NO — CRITICAL (`DATA-01`)** |
| **"Total Attempts"** | `progress.tsx:56,144` | `practiceRepository.getGlobalMasteryMetrics().totalAttempts` | **Individual question attempts (Gen 2)** | — (correct label) |
| **Overall Accuracy** | `HomeScreen.tsx` vs `progress.tsx:89` | `HomeScreen`: Gen 1 `quizResults` (`globalAccuracy`); `progress.tsx`: Gen 2 `masteryStore` | Two different populations & denominators | **NO (`DATA-01`)** |
| **Active Mistakes** | `HomeScreen.tsx`, `practice.tsx`, `progress.tsx`, `mistake-bank.tsx`, `profile.tsx`, `concepts.tsx` | Gen 2 `users/{uid}/mistakes` (`status !== "RESOLVED"`) | Concept-level mistakes only; Gen 1 `mistakeBank` excluded | **Consistent among Gen 2 screens; omits Gen 1 (`DATA-04`)** |
| **Mastered Concepts** | `HomeScreen.tsx`, `progress.tsx`, `profile.tsx`, `concepts.tsx` | Gen 2 `users/{uid}/mastery` (`state === "MASTERED"`) | 3 consecutive correct on Gen 2 items | **Consistent** |
| **Daily Progress & Streak** | `HomeScreen.tsx:106-123` (one-shot `getDoc`), updated by `quiz.tsx` & `dailytopics.tsx` | `users/{uid}/meta/retention` | **Gen 2 `practice-session.tsx` NEVER updates streak/daily progress!** | **NO (`DATA-02`)** |
| **Recommendations / Next Action** | `HomeScreen.tsx`, `practice.tsx`, `learn.tsx` | 3 different sources: `IntelligenceContext`, `getRecommendedNextAction()`, hardcoded `subjects[0]/topics[0]/concepts[0]` | Divergent advice across tabs | **NO (`DATA-03`)** |
| **Bonus XP** | `dailytopics.tsx:129-130,275` | Local state only | Display-only (honestly disclosed) | **Consistent (not persisted)** |
| **Topic Completion (`topicProgress`)** | Written by `quiz.tsx:107,205` | `users/{uid}/topicProgress` | **0 readers anywhere in app** | **Dead write (`DATA-05`)** |
