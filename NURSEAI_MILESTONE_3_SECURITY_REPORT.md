# NURSEAI — MILESTONE 3 SECURITY REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Auditor:** Independent QA Auditor Subagent (`d17f09f9-...`)

## 1. Security Controls Verified
- **Authentication enforced:** All `/review/*` routes require `verifyToken` (Firebase Admin `verifyIdToken`). Unauthenticated callers receive HTTP `401`.
- **Server-side RBAC only:** `extractReviewerIdentity()` reads roles strictly from verified `req.user` custom claims; request body/query `role` or `roles` fields are completely ignored. Default role is `STUDENT`.
- **Least-privilege clinical gate:** `ADMIN` cannot approve or publish clinical content. Only `CLINICAL_REVIEWER` holds `APPROVE_CLINICAL` and `PUBLISH_CLINICAL`.
- **Default-deny Firestore rules:** `clinicalReviewItems`, `clinicalReviewAudit`, `clinicalReviewVersions`, and `clinicalReviewIdempotency` are blocked from all client reads/writes by `match /{document=**} { allow read, write: if false; }`.
- **Tamper-evident audit trail:** Append-only SHA-256 hash chain detects silent mutation, deletion, or reordering.
- **No secrets committed:** Staging probe printed env var key names only (`OPENAI_API_KEY`).

## 2. Independent QA Audit Findings & Remediations
| # | Severity | Finding | Remediation Status |
|---|---|---|---|
| 1 | HIGH | `createFirestoreReviewStore` issued `ftx.get` after `ftx.set` (runtime failure on real Firestore) | **FIXED** — cached reads & pre-read version history before any writes; strict test double added |
| 2 | HIGH | Global unscoped `idempotencyKey` allowed cross-item/cross-actor collision | **FIXED** — composite SHA-256 key (`uid:permission:itemId:key`) + `AC-M3-018` test |
| 3 | HIGH | `legalClearance !== "CLEARED"` not checked on approve/publish | **FIXED** — enforced `LEGAL_CLEARANCE_REQUIRED` (400) + `AC-M3-017` test |
| 4 | MEDIUM | Unawaited `seedItem` loop in `backend/server.js` created startup race | **FIXED** — `await seedReviewQueue()` before `app.listen(3000)` |
| 5 | MEDIUM | `app/clinical-review.tsx` rendered error messages in green | **FIXED** — separated `actionError` (`#FFB4AB`) from `actionMessage` (`#4EDEA3`) |
| 6 | MEDIUM | Missing `Resubmit` action button in UI | **FIXED** — added `Resubmit` button wired to `/review/items/:itemId/resubmit` |
| 7 | LOW | Multi-role `authorRole` picked `roles[0]` | **FIXED** — `pickAuthorRole()` selects authorizing clinical role + `AC-M3-019` test |

## 3. Remaining Non-Blocking Notes
- Scale note: Firestore audit/version arrays should move to subcollections before high-volume production use (1 MiB doc limit).
- Rate limiter in local dev falls back to in-memory mode (Upstash Redis credentials not configured).
- `system-pubmed-ingestion` created-audit event uses `actorRoles: ["ADMIN"]` as placeholder system actor marker (not a human reviewer).
