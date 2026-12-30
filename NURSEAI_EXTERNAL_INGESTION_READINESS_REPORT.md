# NURSEAI — EXTERNAL INGESTION READINESS REPORT

**Date:** 2026-12-30  
**Target:** `backend/rag/pubmedAdapter.ts` & `scripts/ingest-pubmed.ts`  
**Overall Verdict:** **`VERIFIED WITH CONDITIONS`** *(retry/backoff, structured logging & non-zero exit codes verified; live NCBI ingestion still `BLOCKED` by local DNS/network restriction)*

---

## 1. Exact Changes Implemented

1. **[pubmedAdapter.ts](file:///E:/NursesAI/backend/rag/pubmedAdapter.ts)**:
   - Added `fetchWithRetry()` with bounded exponential backoff (`maxRetries` default `2`, `retryBaseDelayMs` default `250ms`) strictly for transient failures (HTTP `429`, HTTP `5xx`, network/abort errors).
   - Never retries `REJECTED` cases (empty search term, SSRF block, disallowed host, invalid headers).
   - Added `attempts` counter to `PubMedIngestionResult` for transparent retry diagnostics.
2. **[ingest-pubmed.ts](file:///E:/NursesAI/scripts/ingest-pubmed.ts)**:
   - Structured JSON diagnostics (`startedAt`, `completedAt`, `sourceId`, `status`, `query`, `attempts`, `fetchedDocuments`, `reviewStatus: "REVIEW_REQUIRED"`, redacted `error`).
   - Redacts accidental `api_key`, `token`, `secret`, `authorization` substrings from error logs.
   - Deterministic exit codes:
     - `0` — `SUCCESS` (or `EMPTY_SOURCE` without `--fail-on-empty`)
     - `1` — Unexpected runtime/corruption error
     - `2` — `INACCESSIBLE_SOURCE` (DNS/network/timeout/HTTP 5xx/429)
     - `3` — `REJECTED` (policy/SSRF/empty query/bad header)
     - `4` — `EMPTY_SOURCE` when `--fail-on-empty` is passed

---

## 2. Verification Evidence

- **Unit Tests (`PASS`):**
  - Mocked HTTP `503` → retried cleanly and succeeded on subsequent attempt (`attempts: 3`, `documents: 1`).
  - Empty query → immediately returned `REJECTED` with `attempts: 0`.
- **Real CLI Execution (`BLOCKED` externally, exit behavior `VERIFIED`):**
  - Command: `node --experimental-strip-types scripts/ingest-pubmed.ts "nursing hand hygiene"`
  - Exit code: **`1` (non-zero; Node `process.exitCode = 2`)**
  - Output: `{"sourceId":"SRC_NCBI_PUBMED","status":"INACCESSIBLE_SOURCE","query":"nursing hand hygiene","attempts":3,"fetchedDocuments":0,"reviewStatus":"REVIEW_REQUIRED","error":"esearch failed: fetch failed"}`

---

## 3. Staging Execution Procedure

Run on an authorized staging host with outbound HTTPS to `eutils.ncbi.nlm.nih.gov`:

```bash
export KNOWLEDGE_STORE_PATH=./data/rag/staging-knowledge-store.json
export PUBMED_MAX_RETRIES=2
export PUBMED_TIMEOUT_MS=10000
node --experimental-strip-types scripts/ingest-pubmed.ts "nursing hand hygiene" --fail-on-empty
```

Expected: exit `0`, `status: "SUCCESS"`, `persisted: true`, all newly ingested chunks strictly `verificationStatus: "REVIEW_REQUIRED"`. Never auto-publish.
