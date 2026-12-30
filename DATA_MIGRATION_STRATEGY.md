# NURSEAI — DATA MIGRATION & ROLLBACK STRATEGY (PHASE 1)

**Project:** `E:\NursesAI`  
**Status:** Non-Destructive Strategy (NO live production migration executed)

---

## 1. Safety Principles
- **Read-Preserving First:** All existing Gen 1 Firestore collections (`quizResults`, `topicProgress`, `mistakeBank`) remain intact and readable.
- **No Destructive Operations:** Nothing deletes historical user records.
- **Approval Gate:** Any script that reads/writes live production Firestore data requires **explicit user approval** and a dry-run report before execution.

---

## 2. Migration Path (Phased, Zero-Downtime)

1. **Stage A (Phase 1 — Current):**
   - Introduce shared `data/practice/retention.ts` helper for `meta/retention` (eliminating 3 divergent streak calculations).
   - Fix `app/quiz.tsx` `mistakeBank` merge so `createdAt` is only written on document creation (`firstFailedAt` preserved).
   - Add `practiceRepository.subscribe()` reactivity and RN-safe `generateAttemptId()`.
   - Reconcile local `data/pyq/safe-report.md` and `manifest.json` documentation so duplicate `Fundamentals` entries and quarantined `Pharmacology` records are clearly tracked without deleting raw files.

2. **Stage B (Future — Optional, Approval-Gated):**
   - Backfill script (dry-run by default) to map historical `users/{uid}/mistakeBank` records that match a canonical `conceptId` into `users/{uid}/mistakes/{conceptId}` with `migratedFrom: "mistakeBank"` provenance marker.
   - Skip any record without a verified canonical `conceptId` mapping (never invent fake concept links).

3. **Stage C (Future — Deprecation Only After Verification):**
   - Once all screens read exclusively from Gen 2 `practiceRepository` and `meta/retention`, mark `IntelligenceContext` legacy paths read-only.

---

## 3. Rollback Strategy
- All Phase 1 changes are **code-only** and additive (new pure helpers, optional subscription API, fixed timestamp semantics).
- Rollback = revert the Phase 1 commit(s); zero Firestore schema migration means zero database rollback risk.
- Any future Stage B script must export a JSON snapshot before writing and only write with `{ merge: true }` plus `migratedFrom` tags so migrated documents can be cleanly identified and rolled back.
