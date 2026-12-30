# NURSEAI — RAG END-TO-END INTEGRATION REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-30  
**Status:** **`END-TO-END PIPELINE INTEGRATED & UNIT/INTEGRATION-TESTED — LIVE OUTBOUND NCBI & HUMAN APPROVAL PENDING`**

---

## 1. Initial Caller Audit vs. Current Integration State
Prior to this pass, `git grep` confirmed **0 production callers** for all 6 utilities (`sourceRegistry`, `urlSecurity`, `documentPipeline`, `pubmedAdapter`, `hybridRetriever`, `questionGenerator`).

Now **connected end-to-end**:
- **`backend/server.js`** → `createFileKnowledgeStore` → `retrieveHybrid` (`includeReviewRequired: false`) → `isolateRetrievedEvidence` → `createAskV2Route` on `POST /ask-v2`.
- **`scripts/ingest-pubmed.ts`** → `getSourceById("SRC_NCBI_PUBMED")` → `fetchPubMedArticles` → `processKnowledgeDocument` → `createFileKnowledgeStore` (`save()` atomic write via `.tmp` rename).
- **Idempotent storage & re-versioning:** Verified in `__tests__/rag-norcet-e2e-integration.test.ts` (reload dedupe, re-versioning marks prior chunks `SUPERSEDED`, `REVIEW_REQUIRED` chunks excluded from `/ask-v2` retrieval).

## 2. PubMed Live Request Root Cause (Verified, Not Guessed)
Direct Node diagnostic (`BypassSandbox: true`):
```text
DNS_ERR: ENOTFOUND getaddrinfo ENOTFOUND eutils.ncbi.nlm.nih.gov
FETCH_ERR: fetch failed UND_ERR_CONNECT_TIMEOUT Connect Timeout Error (attempted address: eutils.ncbi.nlm.nih.gov:443, timeout: 10000ms)
```
- **Root cause:** This local host's DNS/network cannot resolve or connect to `eutils.ncbi.nlm.nih.gov:443` — **not** an adapter bug.
- **Staging verification command (run on host with open DNS/HTTPS):**
  ```bash
  node --experimental-strip-types scripts/ingest-pubmed.ts "nursing hand hygiene"
  ```

## 3. Storage & Vector-Search Evaluation
- **Current adapter:** `backend/rag/knowledgeStore.ts` (`createFileKnowledgeStore`) provides persistent, atomic, idempotent local/staging storage for sources, document metadata, versions, and chunks — **zero new DB cost**.
- **Vector search note:** Lexical overlap + optional cosine similarity is implemented as a clean interface (`embedding?: number[]`), **not** a distributed production vector database. Before scaling past a few thousand chunks, plug a Firestore vector index, `pgvector`, or Qdrant adapter behind the `KnowledgeStore` interface (approval-gated).

## 4. Evidence Matrix
| Capability | Implemented | Unit-Tested | Integration-Tested | Verified Live External | Verified Staging | Human Approval |
|---|---|---|---|---|---|---|
| Source registry & SSRF guard | Yes | Yes | Yes | N/A | No | Pending (non-PubMed) |
| PubMed E-utilities adapter | Yes | Yes (mocked) | Yes (runner built) | **NO (`ENOTFOUND`)** | Pending | Required for clinical publish |
| Document pipeline & prompt isolation | Yes | Yes | Yes | N/A | No | Required |
| Persistent idempotent Knowledge Store | Yes | Yes | Yes (disk reload) | N/A | No | Pending (prod DB choice) |
| AskAI `/ask-v2` connected retrieval | Yes | Yes | Yes | No | Pending | Pending |
| Approval/expiry/conflict enforcement | Yes | Yes | Yes | N/A | No | Qualified reviewer required |
