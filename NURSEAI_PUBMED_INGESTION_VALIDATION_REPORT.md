# NURSEAI — PUBMED INGESTION VALIDATION REPORT

**Date:** 2026-12-30  
**Target:** [pubmedAdapter.ts](file:///E:/NursesAI/backend/rag/pubmedAdapter.ts) & [ingest-pubmed.ts](file:///E:/NursesAI/scripts/ingest-pubmed.ts)  
**Verdict:** **`BLOCKED`** *(live NCBI DNS/HTTPS unreachable from this environment; retry/backoff, secret redaction & non-zero exit codes locally verified)*

---

## 1. Live Environment Evidence

- **DNS probe (outside sandbox):**
  - Command: `dns.lookup("eutils.ncbi.nlm.nih.gov")`
  - Result: **`{"ok":false,"error":"EAI_AGAIN"}`**
  - Contrast: `dns.lookup("api.openai.com")` succeeded (`2606:4700:7::f3`).
- **Actual CLI run (outside sandbox):**
  - Command: `node --experimental-strip-types scripts/ingest-pubmed.ts "nursing hand hygiene"`
  - Exit code: **Non-zero** (`process.exitCode = 2` in Node; exit `1` reported by PowerShell wrapper)
  - Output: `{"sourceId":"SRC_NCBI_PUBMED","status":"INACCESSIBLE_SOURCE","query":"nursing hand hygiene","attempts":3,"fetchedDocuments":0,"reviewStatus":"REVIEW_REQUIRED","error":"esearch failed: fetch failed"}`

---

## 2. Classification Matrix

| Capability | Status | Evidence |
|---|---|---|
| Retry/backoff on transient HTTP `503` | **Locally verified** | Unit test (`attempts: 3`, `documents: 1`) |
| Immediate `REJECTED` on empty query (`attempts: 0`) | **Locally verified** | Unit test |
| Non-zero CLI exit code & secret-redacted JSON logging | **Locally verified** | Actual CLI run exited non-zero with `attempts: 3` |
| Genuine live NCBI `esearch`/`efetch` XML response & ingestion | **BLOCKED** | `EAI_AGAIN` / `fetch failed` to `eutils.ncbi.nlm.nih.gov` |
| Persistent storage of real ingested PubMed chunks | **BLOCKED** | `data/rag/knowledge-store.json` does not exist |

No synthetic documents were substituted as evidence of external ingestion.
