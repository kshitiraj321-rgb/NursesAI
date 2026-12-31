# NURSEAI — M3 FINAL ACCEPTANCE AUDIT & M4 CONTROLLED HANDOFF

**Project:** `E:\NursesAI` | **Branch:** `main` | **Audited Commit:** `231ba8b`  
**Audit Date:** 2026-12-31  
**Independent QA Re-Auditor:** `b426eeb9-a96d-4eba-a365-fb0900ac1f64` (read-only verification of committed code)  
**Final M3 Certification:** **`CONDITIONALLY ACCEPTED`** *(not upgraded to `ACCEPTED` while live staging Firestore, Java emulator, Android device validation, and qualified human clinical review remain external blockers/pending)*

---

## 1. Acceptance Criteria Traceability (`AC-M3-001` – `AC-M3-019`)

| Criterion ID | Original Requirement | Implemented Behaviour | Source File & Function | Exact Test Name (`__tests__/milestone3-clinical-review.test.ts`) | Test Result | Evidence | Audit Decision |
|---|---|---|---|---|---|---|---|
| `AC-M3-001` | Unauthenticated users denied access to review actions | Missing/invalid `req.user` returns HTTP `401` `UNAUTHENTICATED`; routes gated by `verifyToken` | `backend/review/reviewHandler.ts` (`extractReviewerIdentity`), `backend/review/reviewService.ts` (`assertAuthorized`), `backend/server.js:295-303` | `AC-M3-001: Unauthenticated users cannot access review actions (401)` | PASS | Jest 19/19 (7.101 s); full suite 20/20 | **PASS** |
| `AC-M3-002` | Students cannot approve, reject, publish, or view queue | `STUDENT` absent from all `ROLE_PERMISSIONS`; returns HTTP `403` `FORBIDDEN` | `backend/review/contracts.ts` (`ROLE_PERMISSIONS`, `hasReviewPermission`), `backend/review/reviewService.ts` (`assertAuthorized`) | `AC-M3-002: Student cannot view queue, approve, reject, or publish (403)` | PASS | Jest assertion on 403 `FORBIDDEN` | **PASS** |
| `AC-M3-003` | Ordinary `ADMIN` and `REVIEWER` cannot bypass clinical approval or publish | `APPROVE_CLINICAL` and `PUBLISH_CLINICAL` restricted exclusively to `CLINICAL_REVIEWER`; item stays unpublished | `backend/review/contracts.ts:206-215`, `backend/review/reviewService.ts:523-575` (`approveItem`, `publishItem`) | `AC-M3-003: Ordinary ADMIN and REVIEWER cannot bypass clinical approval or publish (403)` | PASS | Verified `published: false`, status unchanged | **PASS** |
| `AC-M3-004` | Spoofed role in request body/query is ignored | Identity extracted exclusively from verified `req.user` custom claims; defaults to `STUDENT` | `backend/review/reviewHandler.ts:34-69` (`extractReviewerIdentity`) | `AC-M3-004: Spoofed role in request body is ignored; only verified token claims count` | PASS | Body `role: "CLINICAL_REVIEWER"` returns 403 | **PASS** |
| `AC-M3-005` | Qualified `CLINICAL_REVIEWER` can claim, approve, and publish eligible material | `claimReview` → `UNDER_REVIEW`, `approveItem` → `HUMAN_VERIFIED` (`published: false`), separate `publishItem` → `PUBLISHED` (`published: true`) | `backend/review/reviewService.ts:408-420, 523-575` | `AC-M3-005: Qualified CLINICAL_REVIEWER can claim, approve, and publish eligible item` | PASS | 4 audit events, 4 version snapshots, `auditIntegrityValid: true` | **PASS** |
| `AC-M3-006` | Rejected material remains unpublished and cannot be published | `REJECTED` is terminal (`ALLOWED_REVIEW_TRANSITIONS.REJECTED = []`); `published` forced `false` | `backend/review/contracts.ts:198`, `backend/review/reviewService.ts:302-305, 498-521` | `AC-M3-006: Rejected material remains unpublished and cannot be published` | PASS | Publish attempt returns 409 `INVALID_TRANSITION` | **PASS** |
| `AC-M3-007` | Revision request and resubmission workflow preserves full audit trail | `UNDER_REVIEW` → `REVISION_REQUESTED` → `REVIEW_REQUIRED` → `UNDER_REVIEW` → `HUMAN_VERIFIED`; resets assignee | `backend/review/contracts.ts:195-197`, `backend/review/reviewService.ts:453-496` | `AC-M3-007: Revision request and resubmit workflow preserves audit trail` | PASS | 6-event intact SHA-256 chain | **PASS** |
| `AC-M3-008` | Missing citations block approval and publication | `assertCitationsPresent` enforces >=1 valid citation (`sourceId`, `title`, `http(s)` URL) on both `approveItem` and `publishItem` | `backend/review/contracts.ts:229-240`, `backend/review/reviewService.ts:183-194, 529, 560` | `AC-M3-008: Missing citations block approval and publication` | PASS | 400 `MISSING_CITATIONS` *(note: test asserts approve; publish verified by code inspection)* | **PASS** |
| `AC-M3-009` | Conflicting evidence surfaced and must be acknowledged before approval | `hasConflict === true` requires `conflictAcknowledged === true` (strict boolean in handler) | `backend/review/reviewService.ts:531-536`, `backend/review/reviewHandler.ts:212` | `AC-M3-009: Conflicting evidence blocks approval until explicitly acknowledged` | PASS | 400 `CONFLICT_NOT_ACKNOWLEDGED` until acknowledged | **PASS** |
| `AC-M3-010` | Audit history tampering is detected | SHA-256 canonical hash chain linked via `previousEventHash` (`"GENESIS"` start) | `backend/review/reviewService.ts:75-114` (`computeAuditEventHash`, `verifyAuditChain`) | `AC-M3-010: Audit history tampering is detected by SHA-256 hash chain` | PASS | Mutated `actorUid` causes `verifyAuditChain() === false` | **PASS** |
| `AC-M3-011` | Concurrent review decisions do not corrupt records | Optimistic concurrency (`expectedVersion`) + serialized transactions | `backend/review/reviewService.ts:288-293`, `backend/review/reviewStore.ts:157-166` | `AC-M3-011: Concurrent review decisions cannot corrupt records (optimistic concurrency)` | PASS | 1 fulfilled, 1 rejected 409 `CONCURRENCY_CONFLICT` | **PASS** |
| `AC-M3-012` | Idempotency prevents duplicate audit events on retried requests | Cached result returned without re-applying transition or appending duplicate audit event | `backend/review/reviewService.ts:276-279, 323-325` | `AC-M3-012: Idempotency key prevents duplicate audit events on retried requests` | PASS | Same version, 2 total audit events | **PASS** |
| `AC-M3-013` | Generated NORCET questions stay unpublished until approval & publication | `buildReviewItemFromQuestion` forces `status: "REVIEW_REQUIRED"`, `published: false`, `origin: "AI_GENERATED"` | `backend/review/reviewStore.ts:110-143` | `AC-M3-013: Generated NORCET questions remain unpublished until approval & publication` | PASS | `published: false`, `status: "REVIEW_REQUIRED"` | **PASS** |
| `AC-M3-014` | Existing 6 PubMed abstracts & 26 chunks preserved as `REVIEW_REQUIRED`, 0 prod leaks | Read-only check against `data/rag/knowledge-store.json` + `retrieveHybrid(..., { includeReviewRequired: false })` | `data/rag/knowledge-store.json`, `backend/review/reviewStore.ts:62-104` | `AC-M3-014: Existing 6 PubMed abstracts and 26 REVIEW_REQUIRED chunks remain preserved and excluded from prod retrieval` | PASS | 6 docs, 26 chunks, all `REVIEW_REQUIRED`, 0 prod leaks | **PASS** |
| `AC-M3-015` | Firestore transactional adapter executes reads-before-writes cleanly | Read caching guarantees zero `ftx.get` calls after `ftx.set`; pre-reads version history | `backend/review/reviewStore.ts:413-485`, `backend/review/reviewService.ts:275-327` | `AC-M3-015: Firestore transactional adapter executes lifecycle & audit cleanly` | PASS *(synthetic double)* | Strict test double throws on read-after-write; **live Firestore NOT VERIFIED** | **PASS (LOCAL DOUBLE)** / **BLOCKED (LIVE STAGING)** |
| `AC-M3-016` | File-backed review store persists decisions atomically across reloads | Atomic PID+UUID temp file rename across fresh store instance | `backend/review/reviewStore.ts:268-371` (`createFileReviewStore`) | `AC-M3-016: File-backed review store persists decisions atomically across reloads` | PASS | Reloaded v2 `UNDER_REVIEW`, `auditIntegrityValid: true` | **PASS** |
| `AC-M3-017` | Non-`CLEARED` `legalClearance` blocks clinical approval & publication | `assertLegalClearance` rejects `PENDING`/`RESTRICTED` with 400 `LEGAL_CLEARANCE_REQUIRED` | `backend/review/reviewService.ts:163-170, 530, 561` | `AC-M3-017: Non-CLEARED legalClearance blocks clinical approval` | PASS | 400 on `PENDING` *(note: `RESTRICTED` & publish verified by code inspection)* | **PASS** |
| `AC-M3-018` | Idempotency key isolated across actor, permission, and itemId | Composite SHA-256 hash of `${actor.uid}:${permission}:${itemId}:${rawKey}` | `backend/review/reviewService.ts:172-181` (`buildScopedIdempotencyKey`) | `AC-M3-018: Idempotency key is scoped by actor, permission, and itemId` | PASS | Shared key runs independently on item A & B *(note: actor/permission verified by code inspection)* | **PASS** |
| `AC-M3-019` | Multi-role `authorRole` picks authorizing clinical role over `STUDENT` | `pickAuthorRole` selects highest-priority authorizing role (`CLINICAL_REVIEWER` > `REVIEWER` > `ADMIN` > `STUDENT`) | `backend/review/reviewService.ts:143-161` | `AC-M3-019: Multi-role authorRole picks authorizing clinical role over STUDENT` | PASS | `notes[0].authorRole === "CLINICAL_REVIEWER"` | **PASS** |

---

## 2. Verification of the 7 Prior QA Fixes (Commit `231ba8b`)
1. **Legal-clearance enforcement** (`reviewService.ts:163-170, 530, 561`) — **EFFECTIVE**
2. **Idempotency key scoping** (`reviewService.ts:172-181`) — **EFFECTIVE**
3. **Firestore transaction read-before-write ordering** (`reviewService.ts:275-327`, `reviewStore.ts:413-485`) — **EFFECTIVE** (against strict local test double)
4. **Startup queue seeding race condition** (`backend/server.js:303-305`) — **EFFECTIVE**
5. **Resubmit UI control** (`app/clinical-review.tsx:480-485`) — **EFFECTIVE** (source inspection)
6. **UI error vs success state separation** (`app/clinical-review.tsx:66-67, 449-454`) — **EFFECTIVE** (source inspection)
7. **Multi-role `authorRole` selection** (`reviewService.ts:143-161`) — **EFFECTIVE**

---

## 3. Integration & Security Verification (Commit `231ba8b`)
- **Full Jest suite (`npm test -- --silent`):** **20 passed, 20 total suites; 280 passed, 280 total tests** (18.236 s)
- **TypeScript (`npx tsc --noEmit`):** **0 errors** (exit code 0)
- **ESLint (all 7 M3 source/test files):** **0 errors, 0 warnings** (exit code 0)
- **M1 & M2 intact:** `data/rag/knowledge-store.json` verified `6` documents, `26` chunks, all `REVIEW_REQUIRED`, `0` published.
- **No silent publication:** `0` generated questions or PubMed chunks promoted.
- **No secrets exposed:** Working tree clean, no credentials committed.

### Minor Non-Blocking Notes (Tracked for Hardening)
- No automated React Native component/E2E test exists yet for `app/clinical-review.tsx`.
- Narrower test assertions on `AC-M3-008` (publish citation check), `AC-M3-017` (`RESTRICTED` / publish), and `AC-M3-018` (actor/permission scoping) — production code enforces all three.
- `NORCET_QUESTION` items do not currently carry a `legalClearance` field (`assertLegalClearance` runs only when `item.evidence` is present).
- `publishItem` relies on `approveItem` having enforced `conflictAcknowledged` on the prior transition.
- Single-doc audit/version arrays in Firestore should migrate to subcollections prior to high-volume production scale (1 MiB doc limit).

---

## 4. Explicit External Blockers
| Blocker | Status | Required Action |
|---|---|---|
| Live staging Firestore | **BLOCKED** | Provision isolated staging Firebase project & supply `FIREBASE_SERVICE_ACCOUNT` / `FIREBASE_PROJECT_ID` |
| Local Firestore emulator | **BLOCKED** | Install Java runtime to run `npm run test:rules` |
| Physical Android device validation | **NOT VERIFIED** | Run release/preview APK on physical Android device via `adb` |
| Qualified human clinical review | **PENDING QUALIFIED REVIEWERS** | Review & approve/reject the 26 `REVIEW_REQUIRED` PubMed chunks and 227 questions |

---

## 5. Final M3 Certification Decision
**`CONDITIONALLY ACCEPTED`**

All 19 M3 criteria pass in the committed implementation (`231ba8b`) and local/synthetic tests with zero blocking code defects, and all 7 prior QA fixes are independently verified. M3 is **not** upgraded to `ACCEPTED` because live staging Firestore, emulator validation, physical Android validation, and qualified human clinical review remain external blockers/pending.

---

## 6. Controlled M4 Handoff — Student Performance Intelligence

### Reconnaissance Findings (Read-Only)
Existing building blocks discovered without modifying any production data:
- `context/IntelligenceContext.tsx` — currently reads **Gen 1** `users/{uid}/quizResults` (session aggregates, last 50 docs) and computes rough `accuracy`, `attempts = Math.ceil(total/10)`, `mistakes`, `recencyPenalty`, `intelligenceScore`, and `trend`.
- `data/practice/attemptUtils.ts` — RN-safe `generateAttemptId()` and `computeElapsedSeconds()`.
- `data/practice/masteryEngine.ts` — **Gen 2** concept mastery state machine (`UNSEEN` → `IMPROVING` → `MASTERED` → `DUE_FOR_REVIEW` → `RETAINED` / `WEAK`; 3 consecutive correct to master).
- `data/practice/mistakeBank.ts` — **Gen 2** concept mistake tracker (`ACTIVE` → `IMPROVING` → `RESOLVED`; 2 consecutive correct to resolve).

### Mandatory Boundary Preservation for M4
- Keep **Gen 1** and **Gen 2** collections strictly separate (no blind migration or destructive backfill):
  - `quizResults` (session aggregates) ≠ `attempts` (immutable question-level attempts)
  - `mistakeBank` (Gen 1) ≠ `mistakes` (Gen 2 concept-anchored records)
  - `topicProgress` (Gen 1) ≠ `mastery` (Gen 2 concept-anchored records)
- Do **not** invent mastery scores from insufficient data (explicitly return `INSUFFICIENT_DATA` / `confidence: "low"` when attempt count is below threshold).
- M4 analytics must not depend on unverified M3 clinical publication flags to compute historical student accuracy, though any future question-recommendation overlay must label `REVIEW_REQUIRED` content transparently.

### Pre-Implementation M4 Acceptance Criteria (`AC-M4-001` – `AC-M4-010`)
- **`AC-M4-001` (Immutable vs Aggregate Separation):** Compute question-level metrics strictly from `attempts` records and session summaries strictly from `quizResults`; never silently sum both together (prevent double counting).
- **`AC-M4-002` (Accuracy Calculation):** Subject/topic/concept accuracy returns exact `(correct / total) * 100` rounded deterministically, or `null` when `total === 0` (never `NaN` or fabricated `0%`).
- **`AC-M4-003` (Insufficient Data Guard):** Mastery / readiness status returns `INSUFFICIENT_DATA` when concept attempts `< 3` (configurable threshold).
- **`AC-M4-004` (Repeated Mistakes Detection):** Correctly identifies concepts with `failureCount >= 2` from Gen 2 `mistakes` without mutating Gen 1 `mistakeBank`.
- **`AC-M4-005` (Response Time Metrics):** Computes median/mean elapsed seconds from valid non-negative `attempts.elapsedSeconds`, ignoring `undefined`/negative/non-finite values.
- **`AC-M4-006` (Improvement Trends):** Compares recent window vs prior window deterministically (`improving`, `declining`, `stable`, or `insufficient_data` when `< 4` attempts).
- **`AC-M4-007` (Learning Gaps Ranking):** Ranks weak topics/concepts reproducibly with explainable contributing factors (accuracy, repeated mistakes, recency).
- **`AC-M4-008` (Mastery State Consistency):** Reuses `data/practice/masteryEngine.ts` rules (`3` consecutive correct → `MASTERED`; failure drops to `WEAK`).
- **`AC-M4-009` (Gen 1 / Gen 2 Read-Only Compatibility):** Adapter handles legacy records missing optional fields without throwing or modifying Firestore documents.
- **`AC-M4-010` (Automated Coverage & Gates):** Unit + integration tests cover all edge cases (empty history, single attempt, corrupted timestamps, mixed Gen 1/Gen 2); `tsc`, `eslint`, and full Jest suite pass with 0 regressions.
