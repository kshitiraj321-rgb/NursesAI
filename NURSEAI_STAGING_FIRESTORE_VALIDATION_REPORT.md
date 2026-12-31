# NURSEAI — STAGING FIRESTORE VALIDATION REPORT (M3)

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Status:** **`BLOCKED`**

## 1. Environment Probe (Secrets Redacted)
| Check | Result | Notes |
|---|---|---|
| `backend/.env` keys present | `OPENAI_API_KEY` only | No values printed |
| `FIREBASE_SERVICE_ACCOUNT` | **MISSING** | Required for live Firebase Admin SDK staging validation |
| `FIREBASE_PROJECT_ID` | **MISSING** | Defaults to `nurseai-54b3b` in `server.js` (not used for destructive writes) |
| `UPSTASH_REDIS_REST_URL` / `TOKEN` | **MISSING** | Rate limiter falls back to in-memory mode locally |
| Local `java` runtime (for Firestore Emulator) | **NOT INSTALLED** | `firebase emulators:exec` cannot run in this shell |

## 2. Validation Items Status
| Item | Status | Evidence |
|---|---|---|
| Firebase Admin authentication (staging) | **BLOCKED** | Missing staging service account credentials |
| Live Firestore persistence (`clinicalReviewItems`, `clinicalReviewAudit`, `clinicalReviewVersions`, `clinicalReviewIdempotency`) | **BLOCKED** | Missing staging credentials |
| Reads-before-writes transaction compliance | **SYNTHETICALLY TESTED** | Fixed in QA remediation; verified with strict test double that throws on read-after-write |
| Firestore security rules default-deny | **INSPECTED** | `firestore.rules:85-87` blocks all client access to server-only review collections |
| Concurrent decisions & idempotency (live staging) | **BLOCKED** | Missing staging credentials |

## 3. Staging Enablement Steps (Owner Action Required)
1. Provision an isolated staging Firebase project (do **not** test against production `nurseai-54b3b`).
2. Supply `FIREBASE_SERVICE_ACCOUNT` (JSON) and `FIREBASE_PROJECT_ID` via secure environment secrets.
3. Deploy `firestore.rules` (default-deny for review collections) to the staging project.
4. Set custom Auth claims (`{ roles: ["STUDENT"] }`, `{ roles: ["ADMIN"] }`, `{ roles: ["CLINICAL_REVIEWER"], qualificationRef: "..." }`) on dedicated staging test accounts.
5. Run an authenticated staging integration verification pass against `createFirestoreReviewStore`.
6. For long-term scale, migrate audit events and version snapshots from single-document arrays to Firestore subcollections before exceeding 1 MiB per item.
