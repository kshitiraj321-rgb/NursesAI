# MIAA 2.0 — CRITIQUE FINDINGS

**Updated:** 2026-12-31

## Resolved Defects
- **[HIGH — Security] Fail-open `question.legalClearance` check** in `backend/review/reviewService.ts` → **FIXED** (now strictly fail-closed on missing, `PENDING`, `RESTRICTED`, invalid strings, or empty payloads; `buildReviewItemFromQuestion` defaults to `"PENDING"`).
- **[MEDIUM — Reliability] Corrupted mock exam snapshot & delayed timeout on recovery** → **FIXED** in `mockExamEngine.ts` and `app/mock-exam.tsx`.
- **[LOW — Feature Gap] Missing post-submit answer-by-answer review (`TD-MOCK-01`)** → **FIXED** in `app/mock-exam.tsx`.
- **[LOW — Test Gap] Narrower assertions for `TD-M3-03`** → **FIXED** in `__tests__/miaa2-security-and-mock-audit.test.ts`.

## Remaining Open Items
- `B-005`: Firestore audit/version single-doc arrays → subcollections (low urgency until staging enabled).
- External blockers: `B-007` (`@testing-library/react-native`), `B-008` (staging Firestore & Java), `B-009` (Android `adb`), `B-010` (human clinical review).
