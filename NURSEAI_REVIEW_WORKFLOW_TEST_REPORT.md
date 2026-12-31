# NURSEAI — REVIEW WORKFLOW TEST REPORT (M3)

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Suite:** `__tests__/milestone3-clinical-review.test.ts`

## 1. Acceptance Criteria Traceability (`AC-M3-001` – `AC-M3-019`)
| AC ID | Requirement | Validation Level | Expected | Result |
|---|---|---|---|---|
| AC-M3-001 | Unauthenticated users denied (401) | LOCALLY TESTED | 401 on queue & approve | PASS |
| AC-M3-002 | Student cannot view/claim/approve/publish | LOCALLY TESTED | 403 `FORBIDDEN` | PASS |
| AC-M3-003 | `REVIEWER` and `ADMIN` cannot approve/publish | LOCALLY TESTED | 403 `FORBIDDEN`, remains unpublished | PASS |
| AC-M3-004 | Spoofed role in request body ignored | LOCALLY TESTED | 403 using `req.user` only | PASS |
| AC-M3-005 | `CLINICAL_REVIEWER` can claim → approve → publish | LOCALLY TESTED | `PUBLISHED`, `published: true`, audit intact | PASS |
| AC-M3-006 | Rejected item stays unpublished | LOCALLY TESTED | `REJECTED`, publish returns 409 | PASS |
| AC-M3-007 | Revision request & resubmit preserves audit trail | LOCALLY TESTED | 6-event intact SHA-256 chain | PASS |
| AC-M3-008 | Missing citations block approval | LOCALLY TESTED | 400 `MISSING_CITATIONS` | PASS |
| AC-M3-009 | Conflicting evidence requires acknowledgement | LOCALLY TESTED | 400 until `conflictAcknowledged: true` | PASS |
| AC-M3-010 | Audit tampering detected by hash chain | LOCALLY TESTED | `verifyAuditChain` returns `false` | PASS |
| AC-M3-011 | Concurrent decisions cannot corrupt records | LOCALLY TESTED | 1 fulfilled, 1 rejected 409 `CONCURRENCY_CONFLICT` | PASS |
| AC-M3-012 | Idempotency prevents duplicate audit events | LOCALLY TESTED | Same version, 2 events total | PASS |
| AC-M3-013 | Generated NORCET questions stay unpublished | LOCALLY TESTED | `REVIEW_REQUIRED`, `published: false` | PASS |
| AC-M3-014 | 6 PubMed docs & 26 chunks preserved & excluded | LOCALLY TESTED | `0` prod leaks, `26` excluded | PASS |
| AC-M3-015 | Firestore adapter executes reads-before-writes tx | SYNTHETICALLY TESTED | Strict test double throws on read-after-write; lifecycle passes | PASS |
| AC-M3-016 | File-backed store persists atomically across reloads | LOCALLY TESTED | Reloaded state matches v2 + intact audit | PASS |
| AC-M3-017 | Non-`CLEARED` `legalClearance` blocks approval | LOCALLY TESTED | 400 `LEGAL_CLEARANCE_REQUIRED` | PASS |
| AC-M3-018 | Idempotency key scoped by actor/permission/item | LOCALLY TESTED | Reused key on item B executes independently | PASS |
| AC-M3-019 | Multi-role `authorRole` picks clinical role | LOCALLY TESTED | Records `CLINICAL_REVIEWER` over `STUDENT` | PASS |

## 2. Test Classification Summary
- **LOCALLY TESTED:** 18/19 M3 tests + all 19 pre-existing suites (261 tests).
- **SYNTHETICALLY TESTED:** 1/19 M3 test (`createFirestoreReviewStore` with strict reads-before-writes Firestore double).
- **EMULATOR TESTED:** **NOT TESTED** (`java` not installed/on PATH in current environment).
- **STAGING TESTED:** **BLOCKED** (no `FIREBASE_SERVICE_ACCOUNT` / staging Firestore credentials in environment).
- **PRODUCTION TESTED:** **NOT TESTED** (owner approval required).
- **PENDING HUMAN REVIEW:** 26/26 PubMed chunks and 227/227 questions.
