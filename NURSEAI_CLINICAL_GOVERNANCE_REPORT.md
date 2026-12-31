# NURSEAI — CLINICAL GOVERNANCE REPORT (M3)

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Baseline:** `1af65bb`

## 1. Enforced Clinical Lifecycle
```text
AI_GENERATED
    ↓
REVIEW_REQUIRED
    ↓ (claim — REVIEWER / CLINICAL_REVIEWER)
UNDER_REVIEW
    ├──→ REVISION_REQUESTED ──→ (resubmit) ──→ REVIEW_REQUIRED
    ├──→ REJECTED (terminal; published = false permanently)
    └──→ HUMAN_VERIFIED (CLINICAL_REVIEWER only; citations + legalClearance=CLEARED + conflictAck required)
              ↓ (explicit separate publish action — CLINICAL_REVIEWER only)
         PUBLISHED (published = true)
```

## 2. Role-Based Authorization Matrix
| Action | STUDENT | REVIEWER | ADMIN | CLINICAL_REVIEWER |
|---|---|---|---|---|
| View queue / detail | ❌ 403 | ✅ | ✅ | ✅ |
| Claim review | ❌ 403 | ✅ | ❌ 403 | ✅ |
| Add note | ❌ 403 | ✅ | ✅ | ✅ |
| Request revision | ❌ 403 | ✅ | ❌ 403 | ✅ |
| Resubmit revised item | ❌ 403 | ✅ | ✅ | ✅ |
| Reject item | ❌ 403 | ✅ | ❌ 403 | ✅ |
| Approve (`HUMAN_VERIFIED`) | ❌ 403 | ❌ 403 | ❌ 403 | ✅ |
| Publish (`PUBLISHED`) | ❌ 403 | ❌ 403 | ❌ 403 | ✅ |

**Key Invariant:** An ordinary administrator (`ADMIN`) is explicitly NOT a qualified clinical reviewer and cannot approve or publish clinical content.

## 3. Data Integrity & Provenance Safeguards
- **Mandatory citations:** Approval and publication require at least one citation with non-empty `sourceId`, `title`, and `http(s)` `sourceUrl`.
- **Legal clearance gate:** Evidence chunks with `legalClearance !== "CLEARED"` are blocked from clinical approval and publication (`LEGAL_CLEARANCE_REQUIRED`, HTTP 400).
- **Conflict surfacing:** Items with `hasConflict: true` cannot be approved until the qualified clinical reviewer explicitly passes `conflictAcknowledged: true`.
- **Tamper-evident audit chain:** Every event carries `previousEventHash` (`"GENESIS"` for first) and SHA-256 `eventHash` verified by `verifyAuditChain()`.
- **Multi-role attribution:** `pickAuthorRole()` records the authorizing clinical role rather than arbitrarily taking `roles[0]`.

## 4. Current Corpus Clinical Status
- Live PubMed abstracts in `data/rag/knowledge-store.json`: **6**
- Live PubMed chunks: **26** — all **`REVIEW_REQUIRED`**, **`0` published**
- NORCET pattern dataset: **227 questions** — preserved, **not** misrepresented as nationwide NORCET statistics
- Human clinical approvals executed in this session: **0** (`PENDING HUMAN REVIEW`)
