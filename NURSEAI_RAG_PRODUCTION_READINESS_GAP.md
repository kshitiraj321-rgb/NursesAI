# NURSEAI — RAG & NORCET PRODUCTION READINESS GAP

**Date:** 2026-12-30  
**Overall Readiness Verdict:** **`NOT READY FOR PRODUCTION ACTIVATION`** *(infrastructure functionally verified with conditions; blocked by empty approved corpus, PubMed network/DNS restriction, file-backed store limits, and human clinical review)*

---

## 1. Release-Blocking Gaps

| ID | Gap | Severity | Status | Evidence / Owner Action Required |
|---|---|---|---|---|
| **G-01** | **Empty Approved Production Corpus** | **P0 (Blocker)** | **BLOCKED** | `data/rag/knowledge-store.json` does not exist. `0/64` topics, `0/128` concepts, `0/227` questions are `HUMAN_VERIFIED`/`PUBLISHED`. Requires qualified nursing/clinical reviewer sign-off via `CLINICAL_REVIEW_WORKSHEET.json`. |
| **G-02** | **PubMed Live Ingestion Blocked Locally** | **P1 (External)** | **BLOCKED** | `scripts/ingest-pubmed.ts "nursing hand hygiene"` returned `status: "INACCESSIBLE_SOURCE"`, `fetchedDocuments: 0`, `error: "This operation was aborted"`. Prior DNS check showed `ENOTFOUND eutils.ncbi.nlm.nih.gov`. Retry on staging host with permitted HTTPS egress to NCBI. |
| **G-03** | **File-Backed `KnowledgeStore` Not Distributed-Safe** | **P1 (Architecture)** | **VERIFIED LIMITATION** | Two concurrent `createFileKnowledgeStore` instances suffered **silent lost update** (`doc-a` overwritten by `doc-b`). Fixed `${resolved}.tmp` rename path lacks locking. Malformed JSON throws `SyntaxError` with no backup/recovery. Must migrate to Firestore, Postgres/`pgvector`, or Qdrant before multi-instance production. |
| **G-04** | **Human Clinical Review Queue Unworked** | **P0 (Governance)** | **BLOCKED** | All AI-generated NORCET questions remain `REVIEW_REQUIRED` and `published: false`. Zero automated promotion allowed. |

---

## 2. Non-Blocking Code & Quality Gaps Discovered

| ID | Gap | Location | Recommended Fix |
|---|---|---|---|
| **G-05** | `potentialConflict` / `conflictNote` dropped before `/ask-v2` prompt | `backend/server.js` `getApprovedAskV2Context` | Forward `conflictNote` into `createAskV2Route` system prompt / response envelope when `potentialConflict === true`. |
| **G-06** | `incorrectOptionExplanations` returned 3 items instead of 4 | `backend/norcet/generationPipeline.ts`, `questionGenerator.ts` | Enforce length/alignment in JSON schema (`minItems`/`maxItems`) and `validateGeneratedQuestion()`. |
| **G-07** | `evidenceState.safetyState` stays `"SAFE"` on `MISSING_CITATION` and empty `summary` | `backend/askai/askV2Handler.ts` | Set `missingEvidence: true` when `currentContext.length === 0` or `MISSING_CITATION`, and distinguish warning state. |
| **G-08** | Static label `(Production Eligible: false)` in `/ask-v2` system prompt | `backend/askai/askV2Handler.ts:97` | Derive label dynamically from actual provenance eligibility of `currentContext`. |
| **G-09** | `scripts/ingest-pubmed.ts` exits `0` on `INACCESSIBLE_SOURCE` | `scripts/ingest-pubmed.ts` | Return non-zero exit code for CI/cron visibility on failed ingestion. |
| **G-10** | No true vector embeddings pipeline in ingestion | `backend/rag/documentPipeline.ts`, `knowledgeStore.ts` | Add embedding generation & vector index before scaling beyond small lexical corpora. |
| **G-11** | `CLINICAL_REVIEW_WORKSHEET.json` & `firestore-debug.log` not in `.gitignore` | `.gitignore` | Add local artifacts to `.gitignore` before any Git commit. |

---

## 3. Approval Gates Before Production Activation

1. **Staging Ingestion Verification:** Run `scripts/ingest-pubmed.ts` from a staging host with confirmed HTTPS access to `eutils.ncbi.nlm.nih.gov` and inspect stored `REVIEW_REQUIRED` chunks.
2. **Distributed Knowledge Store:** Replace `createFileKnowledgeStore` with a transactional/locking backend (Firestore or `pgvector`/Qdrant) for multi-instance deployments.
3. **Qualified Clinical Sign-Off:** Human nursing reviewer approves target corpus chunks & generated questions before flipping status to `PUBLISHED` / `published: true`.
4. **Owner Approval:** Explicit authorization required before deploying rules, backend, or clinical content to production.
