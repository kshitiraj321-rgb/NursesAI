# NURSEAI — PHASE 5.2: HISTORICAL DATA COMPATIBILITY AUDIT

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Scope:** Strictly read-only audit of Gen 1 vs. Gen 2 Firestore collections, read/write paths, schema equivalence, data-loss risks, and hardened `firestore.rules` impact. Zero code, schemas, rules, or data were modified.  
**Final Verdict:** **`COMPATIBLE WITH CONDITIONS`**

---

## 1. Existing Data Architecture

NurseAI currently persists student state across **9 user-scoped Firestore paths** under `users/{uid}/`:

- **Gen 2 (Canonical "Product B" — Concept-Anchored):** `attempts/{attemptId}`, `mistakes/{conceptId}`, `mastery/{conceptId}`
- **Shared (Both Eras):** `meta/retention`
- **Gen 1 (Legacy — Topic/Question-String Keyed):** `quizResults/{autoId}`, `topicProgress/{safeTopicId}`, `mistakeBank/{mId}`, `messages/{autoId}`, `feedback/{autoId}`

**Crucial verified fact:** `git grep -n "conceptId" -- data/pyq app/quiz.tsx context/IntelligenceContext.tsx` returned **zero matches (exit `1`)**. Gen 1 data and PYQ chunks contain **no canonical `conceptId`**.

---

## 2. Collection & Schema Mapping

| Entity Group | Gen 1 Collection & Key | Gen 1 Fields | Gen 2 Collection & Key | Gen 2 Fields | Equivalent? |
|---|---|---|---|---|---|
| **Attempt / Result History** | `quizResults/{autoId}` | `topic`, `score`, `total`, `correctAnswers`, `totalQuestions`, `weakTopics`, `strongTopics`, `createdAt`, `lastAttemptAt` (no `userId`, no `questionId`, no `conceptId`) | `attempts/{attemptId}` | `id`, `userId`, `questionId`, `conceptId`, `topicId`, `mode`, `selectedOptionIndex`, `correctOptionIndex`, `isCorrect`, `timeSpentSeconds`, `attemptedAt` | **NO** — session aggregate vs. single-question event |
| **Mistakes** | `mistakeBank/{safeTopic_cyrb53Hash}` | `question`, `options`, `answer`, `explanation?`, `year?`, `sourceType`, `subject`, `topic`, `mastered: boolean`, `mistakeCount`, `createdAt`, `lastFailedAt`, `lastCorrectedAt?` (no `userId`, no `conceptId`) | `mistakes/{conceptId}` | `id`, `userId`, `conceptId`, `topicId`, `questionId`, `failureCount`, `consecutiveCorrect`, `status` (`ACTIVE`/`IMPROVING`/`RESOLVED`), `firstFailedAt`, `lastFailedAt`, `resolvedAt?` | **NO** — question-hash boolean vs. concept-anchored 2-streak state machine |
| **Progress / Mastery** | `topicProgress/{safeTopicId}` | `status`, `lastScore?`, `attempts?`, `updatedAt` (no `userId`, no `conceptId`) | `mastery/{conceptId}` | `userId`, `conceptId`, `topicId`, `subjectId`, `state`, `totalAttempts`, `correctAttempts`, `consecutiveCorrect`, `easeFactor`, `intervalDays`, `lastAttemptAt?`, `masteredAt?`, `nextReviewAt?` | **NO** — topic completion flag vs. concept spaced-repetition model |
| **Streak & Retention** | `meta/retention` *(shared)* | `dailyGoal`, `todayProgress`, `lastActiveDate`, `streak`, `completedToday` | `meta/retention` *(same doc)* | Same shape, updated via `data/practice/retention.ts` | **YES** — unified in Phase 1 |
| **Chat & Feedback** | `messages/{autoId}`, `feedback/{autoId}` | Message/feedback docs (no `userId` in body) | *No separate Gen 2 collection* | Same collections | **YES** — single path |

---

## 3. Read / Write Dependency Map

| Collection | Written By | Actively Read By | Preserved by Current Code? |
|---|---|---|---|
| `attempts` | `practiceRepository.recordAttempt` | *Write-only log (not queried in UI yet)* | Yes (append-only) |
| `mistakes` | `practiceRepository.recordAttempt` | `practice.tsx`, `mistake-bank.tsx`, `mistake-detail.tsx`, `concepts.tsx`, `HomeScreen.tsx`, `profile.tsx`, `progress.tsx` | Yes |
| `mastery` | `practiceRepository.recordAttempt` | `practice.tsx`, `concepts.tsx`, `HomeScreen.tsx`, `profile.tsx`, `progress.tsx` | Yes |
| `meta/retention` | `app/quiz.tsx`, `app/dailytopics.tsx` (via `updateRetention()`) | `hooks/useRetention.ts`, `HomeScreen.tsx` | Yes (full-doc write clears stale `completedToday` keys) |
| `quizResults` | `app/quiz.tsx` | `context/IntelligenceContext.tsx` (`orderBy createdAt desc, limit 50`) → `HomeScreen.tsx` | Yes |
| `topicProgress` | `app/quiz.tsx` | *Not read in current UI* | Yes (still written, untouched) |
| `mistakeBank` | `app/quiz.tsx` (`buildLegacyMistakeDoc` preserves `createdAt`) | `app/quiz.tsx?type=mistake` (`where mastered == false, limit 15`) | Yes (**no longer shown in Home/Profile**) |
| `messages` | `app/(tabs)/askai.tsx` (legacy bug fixed: writes `fullText`) | `app/(tabs)/askai.tsx` | Yes |
| `feedback` | `app/(tabs)/askai.tsx` | *Write-only log (not read in UI)* | Yes |

---

## 4. Compatibility Gaps & Data-Loss / Duplication Risks

1. **Silent visibility gap for legacy users (Medium UX risk):** Existing Gen 1 users who practiced exclusively via `/quiz` have records in `mistakeBank`, `quizResults`, and `topicProgress`, **not** in `mistakes` or `mastery`.
   - `HomeScreen.tsx` still shows `quizResults` accuracy/attempts via `IntelligenceContext`, **but** shows `0` active mistakes and `0` mastered concepts from Gen 2 `practiceRepository`.
   - `profile.tsx`, `mistake-bank.tsx`, and `progress.tsx` display **zero** legacy `mistakeBank` / `topicProgress` data.
2. **Data-loss risk:** **LOW** — no historical Gen 1 records are deleted, overwritten, or stripped. `buildLegacyMistakeDoc()` fixed the prior `createdAt` overwrite bug.
3. **Duplication risk:** **MODERATE (conceptual)** — a learner who fails a topic in Gen 1 `/quiz` creates a `mistakeBank` doc, while failing the same topic in Gen 2 `/practice-session` creates a `mistakes` doc. They do not cross-resolve each other.
4. **Heuristic mapping risk (do NOT automate blindly):** Without a canonical `conceptId` on Gen 1 records, attempting to automatically backfill `mistakeBank` → `mistakes` or `quizResults` → `attempts` would require guessing `conceptId`s, violating data integrity and NurseAI's concept-anchored mastery contract.

---

## 5. Recommended Strategy: **Read-Only Compatibility Adapter (NOT Forced Migration)**

**Do NOT run a lossy Gen 1 → Gen 2 backfill.** The schemas are genuinely different:
- **Keep Gen 1 collections intact and read-only-compatible** (zero destructive writes, zero fabricated `conceptId`s).
- **Recommended next UX addition (when approved):** Add a clearly labeled **"Legacy Quiz Mistake Review"** entry point (e.g., on `app/mistake-bank.tsx` or `app/profile.tsx`) that reads `users/{uid}/mistakeBank` (`where("mastered", "==", false)`) and opens `/quiz?type=mistake`, so historical Gen 1 mistakes remain discoverable and reviewable without pretending they are Gen 2 concept records.
- **When future backfill IS justified:** Only backfill `mistakeBank` records that match an **explicitly curated, human-verified** `(topic, questionHash) → conceptId` lookup table, stamping `migratedFrom: "mistakeBank"` and preserving original `createdAt` / `lastFailedAt`. Leave unmapped records in `mistakeBank`.

---

## 6. Impact of Hardened `firestore.rules` (Phase 5.1B/5.1C)

The newly certified `firestore.rules` **safely supports** the compatibility strategy and **protects** against accidental client-side corruption:
- **Client reads/writes:** All legitimate Gen 1 (`quizResults`, `topicProgress`, `mistakeBank`, `messages`, `feedback`), shared (`meta/retention`), and Gen 2 (`attempts`, `mistakes`, `mastery`) operations work unchanged (verified 12/12 in Phase 5.1C emulator suite).
- **Client-side migration blocked intentionally:** Clients cannot overwrite/delete `attempts` or `quizResults`, cannot omit/forge `userId` on Gen 2 collections, and cannot delete `mistakeBank`.
- **Server-side migration path:** Any future curated backfill or GDPR account deletion **must** run server-side via **Firebase Admin SDK** (which bypasses `firestore.rules`), enforcing its own UID validation, idempotency, dry-run diffing, and backup snapshots.

---

## 7. Validation & Rollback Strategy (If Future Backfill Is Ever Approved)
1. Export full per-user JSON snapshot before any write.
2. Run script in `--dry-run` mode on staging/emulator data first; verify mapped vs. skipped counts and exact field preservation (`createdAt`, `lastFailedAt`, `userId`, doc IDs).
3. Write only with `migratedFrom: "mistakeBank"` + `{ merge: true }` and never delete source Gen 1 docs.
4. Rollback = delete only docs tagged `migratedFrom: "mistakeBank"` (or restore snapshot).

---

## 8. Explicit Production Approval Gates
1. **No live data migration** without explicit human approval, backup verification, and staging dry-run report.
2. **No deletion or archival** of Gen 1 collections (`quizResults`, `topicProgress`, `mistakeBank`).
3. **No production `firestore.rules` deployment** without separate explicit approval.

---

## Final Verdict: **`COMPATIBLE WITH CONDITIONS`**

Historical Gen 1 records are **safely preserved with zero data loss** and remain protected under the hardened `firestore.rules`. Gen 2 canonical schemas **cannot** losslessly absorb Gen 1 records without fabricating `conceptId`s.

**Conditions before retiring legacy flows:**
1. Keep Gen 1 collections intact and reviewable via `/quiz?type=mistake`.
2. Surface a small, honest **Legacy Quiz History / Mistake Review** link on Gen 2 screens (`mistake-bank.tsx` / `profile.tsx`) if active production users have existing `mistakeBank` items.
3. Keep `practice-session.tsx` / `HomeScreen.tsx` / `profile.tsx` strictly honest — never blend Gen 1 counts with Gen 2 concept counts or fabricate `conceptId` mappings.
