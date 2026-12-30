# NURSEAI — FIRESTORE STAGING VALIDATION REPORT

**Date:** 2026-12-30  
**Target:** [firestoreKnowledgeStore.ts](file:///E:/NursesAI/backend/rag/firestoreKnowledgeStore.ts) (`ragSources`, `ragDocuments`, `ragChunks`)  
**Verdict:** **`BLOCKED`** *(live staging Firestore credentials absent in environment; local unit-level transactional test double passed)*

---

## 1. Environment Check (Key Names Only — Zero Secrets Logged)

- `.env` keys: `["EXPO_PUBLIC_API_URL"]`
- `backend/.env` keys: `["OPENAI_API_KEY"]`
- Process staging keys present (`FIREBASE_SERVICE_ACCOUNT`, `GOOGLE_APPLICATION_CREDENTIALS`, `FIREBASE_PROJECT_ID`, `STAGING_FIREBASE_SERVICE_ACCOUNT`, `STAGING_FIREBASE_PROJECT_ID`, `UPSTASH_REDIS_REST_URL`): **`[]` (none)**
- Cached Firestore emulator JAR present: `true`
- Local Java on PATH / `.jdk25`: **`false`** (`java` not recognized)

---

## 2. Classification Matrix

| Validation Item | Status | Evidence |
|---|---|---|
| Transactional upsert & duplicate skip (`contentHash`) | **Locally verified** | Unit test with in-memory transactional double in [rag-remediation-hardening.test.ts](file:///E:/NursesAI/__tests__/rag-remediation-hardening.test.ts) |
| Atomic document re-versioning (`SUPERSEDED` → `CURRENT`) | **Locally verified** | Unit test passed |
| Default-deny client boundary (`ragSources`, `ragDocuments`, `ragChunks`) | **Locally verified** | Covered by `match /{document=**} { allow read, write: if false; }` in [firestore.rules](file:///E:/NursesAI/firestore.rules) |
| Concurrent writes across independent live staging instances | **BLOCKED** | Missing staging Firebase Admin credentials |
| Live staging restart persistence & network retry behavior | **BLOCKED** | Missing staging Firebase Admin credentials |

---

## 3. Reproducible Staging Validation Procedure

Once an isolated staging Firebase project and Admin service account are provisioned:

1. Export `FIREBASE_PROJECT_ID=<staging-id>` and `FIREBASE_SERVICE_ACCOUNT=<json>` (never commit).
2. Run two parallel Node processes invoking `createFirestoreKnowledgeStore(admin.firestore())` with distinct `documentId`s and one overlapping `documentId` (v1/v2).
3. Assert: both distinct documents exist, duplicate `contentHash` skips cleanly, v1 chunks are marked `SUPERSEDED`, v2 chunks are `CURRENT` + `REVIEW_REQUIRED`, and a separate process restart reads the identical snapshot.
4. Assert: an unauthenticated or authenticated Firebase **client** SDK read/write to `ragChunks` is rejected (`permission-denied`).
