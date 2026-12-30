# NURSEAI — RAG & NORCET FUNCTIONAL VALIDATION REPORT

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Scope:** End-to-end functional validation of the existing RAG and NORCET pipeline (no architecture rewrite, no production deploy, no PYQ/data mutation, no Git commit).

---

## 1. Workstream Verdicts

| Workstream | Verdict | Key Evidence |
|---|---|---|
| **WS1 — Knowledge Store** (`backend/rag/knowledgeStore.ts`) | **`VERIFIED WITH CONDITIONS`** | Restart persistence, idempotency, duplicate skip, and re-versioning (`SUPERSEDED` → `CURRENT`) **verified**. Multi-instance lost update confirmed (`doc-a` overwritten by `doc-b`). Malformed JSON throws `SyntaxError` (fails fast, no auto-recovery). Production store `data/rag/knowledge-store.json` does **not** exist (empty). |
| **WS2 — External Ingestion** (`scripts/ingest-pubmed.ts`) | **`BLOCKED`** | Actual CLI run for `"nursing hand hygiene"` returned `status: "INACCESSIBLE_SOURCE"`, `fetchedDocuments: 0`, `error: "This operation was aborted"` (exit code `0`). Prior DNS check confirmed `ENOTFOUND eutils.ncbi.nlm.nih.gov`. No successful ingestion fabricated. |
| **WS3 — AskAI Functional Retrieval** (`/ask-v2`) | **`VERIFIED WITH CONDITIONS`** | **Live OpenAI (`gpt-4.1-mini`)** call grounded in synthetic in-memory fixture `TEST_FIXTURE_WHO_HH_01` returned HTTP `200`, ignored `<system>` injection, emitted authoritative `CIT-` citation. Empty store triggers `SAFETY_REFUSAL` for `clinicalReference`/`quiz`. Defect found: `backend/server.js` drops `conflictNote` from `retrieveHybrid`. Live production corpus is **empty**. |
| **WS4 — NORCET Question Generation** (`generationPipeline.ts`) | **`VERIFIED WITH CONDITIONS`** | **Live OpenAI (`gpt-4.1-mini`)** generated `2` original clinical scenarios (max Jaccard `0.1707` and `0.2667` against all **227** real `data/practice/questions.json` items), both `AI_GENERATED`, `REVIEW_REQUIRED`, `published: false`. Mock run rejected exact duplicate (`1.00 >= 0.78`). Defect found: `incorrectOptionExplanations` returned length `3` instead of `4` and validator did not catch it. |
| **WS5 — Integration & Regression** | **`VERIFIED`** | `npx tsc --noEmit` exit `0`. `npm test` **15/15 suites, 237/237 tests passed** (exit `0`, 13.484s). `npx eslint ... --max-warnings 0` across 13 RAG/NORCET/test files exit `0` (0 warnings, 0 errors). |

---

## 2. Detailed WS1 — Knowledge Store Validation Output

Executed in an isolated temp directory via `createFileKnowledgeStore` + `processKnowledgeDocument`:
- Initial upsert: `{ inserted: 1, skippedDuplicate: false }`
- Duplicate re-upsert (same `documentId` + `contentHash`): `{ inserted: 0, skippedDuplicate: true }`
- Reload after simulated restart: `{ sources: 1, documents: 1, chunks: 1 }`
- Re-versioning (`doc-hh` v2): old chunk `doc-hh_7721933e_c0` → `versionLifecycle: "SUPERSEDED"`, new chunk `doc-hh_a82b805e_c0` → `versionLifecycle: "CURRENT"`, both remain `verificationStatus: "REVIEW_REQUIRED"`
- **Concurrent / multi-instance writer test:** `instA` wrote `doc-a`, `instB` wrote `doc-b`; after both saved, reloaded store contained only `["doc-hh", "doc-b"]` — **`doc-a` silently lost** (last-writer-wins; no file locking, fixed `.tmp` rename path).
- **Malformed JSON test:** threw `SyntaxError: Expected property name or '}' in JSON at position 2 (line 1 column 3)` (no silent wipe, no automatic recovery).
- **Live store check:** `data/rag/knowledge-store.json` exists = `false`.

---

## 3. Detailed Evidence Breakdown (Real vs. Mock)

| Check | Real or Mock | Result |
|---|---|---|
| `scripts/ingest-pubmed.ts "nursing hand hygiene"` | **Real CLI + network** | `INACCESSIBLE_SOURCE`, `fetchedDocuments: 0`, `error: "This operation was aborted"` (exit `0`) |
| `dns.lookup("api.openai.com")` (outside sandbox) | **Real DNS** | `{"ok":true,"address":"2606:4700:7::f3"}` |
| `/ask-v2` `clinicalReference` with `TEST_FIXTURE_WHO_HH_01` | **Real OpenAI (`gpt-4.1-mini`)** + synthetic fixture | HTTP `200`, `COMPLETE`, valid `CIT-1798652729389-1`, ignored `<system>` injection |
| `generateOriginalNorcetQuestions` (`count: 2`) vs 227 real Qs | **Real OpenAI (`gpt-4.1-mini`)** + synthetic fixture | `2` accepted (`REVIEW_REQUIRED`, `published: false`), Jaccard `0.1707` / `0.2667` |
| `/ask-v2` governance exclusion, fabricated citation, empty store refusal | **Mock LLM** + real `retrieveHybrid` / `createAskV2Route` | Excluded 3 ineligible chunks; dropped `c_FAKE_999` (`MISSING_CITATION`); `SAFETY_REFUSAL` on empty store |
| `generateOriginalNorcetQuestions` duplicate rejection | **Mock LLM** + real `validateGeneratedQuestion` vs 227 real Qs | Exact copy of `questions.json[0]` rejected (`similarity=1.00 >= 0.78`) |
| `npx tsc --noEmit` | **Real compiler** | Exit `0` (0 errors) |
| `npm test` | **Real Jest runner** | Exit `0` (**15/15 suites, 237/237 tests passed**) |
| `npx eslint ... --max-warnings 0` (13 files) | **Real ESLint** | Exit `0` (0 errors, 0 warnings) |

---

## 4. Companion Reports

- [NURSEAI_ASKAI_RETRIEVAL_EVIDENCE.md](file:///E:/NursesAI/NURSEAI_ASKAI_RETRIEVAL_EVIDENCE.md)
- [NORCET_GENERATION_QUALITY_EVALUATION.md](file:///E:/NursesAI/NORCET_GENERATION_QUALITY_EVALUATION.md)
- [NURSEAI_RAG_PRODUCTION_READINESS_GAP.md](file:///E:/NursesAI/NURSEAI_RAG_PRODUCTION_READINESS_GAP.md)

---

## 5. Boundaries Respected

- No production deployment or Firebase production rules changes.
- No production data migration or modification to `data/practice/questions.json` or `data/pyq/chunks/*.json`.
- No API keys or `.env` values logged or written to any report.
- No automated clinical approval/publication (`0` production items promoted).
- No Git commits performed; all uncommitted and untracked files preserved.
