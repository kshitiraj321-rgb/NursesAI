# NURSEAI — UNIFIED DATA ARCHITECTURE (PHASE 1)

**Project:** `E:\NursesAI`  
**Status:** Approved Phase 1 Specification  
**Baseline Commit:** `2d88a0c`

---

## 1. Architectural Decision

**Canonical Write Target (Gen 2 "Product B"):**
- `users/{uid}/attempts/{attemptId}` — immutable per-attempt event log
- `users/{uid}/mastery/{conceptId}` — canonical concept mastery state machine (`UNSEEN → IMPROVING → MASTERED` at 3 consecutive correct; failure → `WEAK`)
- `users/{uid}/mistakes/{conceptId}` — canonical concept-anchored mistake record (2 consecutive correct to resolve)
- `users/{uid}/meta/retention` — single authoritative streak & daily progress document (updated via shared helper `data/practice/retention.ts`)

**Backward-Compatible Legacy Read/Write Boundary (Gen 1):**
- `users/{uid}/quizResults/{autoId}` — retained for legacy `IntelligenceContext` analytics; **do not delete**.
- `users/{uid}/topicProgress/{safeTopicId}` — retained for legacy compatibility; no new consumers.
- `users/{uid}/mistakeBank/{cyrb53Hash}` — retained for legacy `/quiz?type=mistake` review; **timestamp bug fixed** so `createdAt` is never overwritten on merge.
- `users/{uid}/messages/{autoId}` & `users/{uid}/feedback/{autoId}` — retained for AskAI (owned by Phase 2).

---

## 2. Canonical Ownership Map

| Domain | Authoritative Module | Firestore Path | Mutated By | Read By |
|---|---|---|---|---|
| Concept Mastery | `data/practice/masteryEngine.ts` + `data/practice/repository.ts` | `users/{uid}/mastery/{conceptId}` | `practiceRepository.recordAttempt` | `practice.tsx`, `concepts.tsx`, `progress.tsx`, `HomeScreen.tsx` |
| Mistake Records | `data/practice/mistakeBank.ts` + `data/practice/repository.ts` | `users/{uid}/mistakes/{conceptId}` | `practiceRepository.recordAttempt` | `practice.tsx`, `mistake-bank.tsx`, `mistake-detail.tsx`, `HomeScreen.tsx` |
| Practice Attempts | `data/practice/repository.ts` | `users/{uid}/attempts/{attemptId}` | `practiceRepository.recordAttempt` | Future analytics / audit |
| Streak & Daily Goal | `data/practice/retention.ts` (**new single helper**) | `users/{uid}/meta/retention` | `quiz.tsx`, `dailytopics.tsx`, `practice-session.tsx` | `hooks/useRetention.ts`, `HomeScreen.tsx` |
| Legacy Quiz History | `context/IntelligenceContext.tsx` | `users/{uid}/quizResults/{autoId}` | `app/quiz.tsx` | `IntelligenceContext`, `HomeScreen.tsx` |
| Legacy Mistake Bank | `utils/hash.ts` + `app/quiz.tsx` | `users/{uid}/mistakeBank/{hash}` | `app/quiz.tsx` | `quiz.tsx?type=mistake` (read-only compatibility) |

---

## 3. Repository Reactivity Contract (`TD-17`)

`practiceRepository` remains the synchronous in-memory DAO backed by Firestore, enhanced with a lightweight listener API so React screens re-render automatically when cache/hydration state mutates:

```ts
subscribe(listener: () => void): () => void;
getCacheVersion(): number;
```

No existing method signature is broken; all existing callers continue to work unchanged.

---

## 4. Non-Destructive Invariants
1. Zero Firestore collections deleted or renamed.
2. Zero existing user documents overwritten or stripped.
3. Shared `retention.ts` handles date-diff and streak resets deterministically using explicit ISO `todayString` parameter for testability.
4. `generateAttemptId()` works in every React Native runtime without requiring `crypto.randomUUID()` polyfills.
