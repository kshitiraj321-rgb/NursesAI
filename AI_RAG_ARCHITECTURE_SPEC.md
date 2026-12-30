# NURSEAI — AI & RAG ARCHITECTURE SPECIFICATION (PHASE 2)

**Project:** `E:\NursesAI`  
**Status:** Approved Phase 2 Specification

---

## 1. Core Principles
1. **Grounded & Traceable:** Citations may reference **only** chunk IDs returned by the retrieval adapter for the current request, with verified provenance metadata.
2. **No Self-Certification:** An LLM can **never** promote content to `HUMAN_VERIFIED` or `PUBLISHED`. Clinical content without valid clearance, publication status, or active (non-expired) review date is excluded from clinical/quiz retrieval.
3. **Deterministic Isolation:** Clinical calculators (`utils/calculators/*`) and deterministic PYQ quizzes remain strictly independent of RAG/LLM generation.
4. **Honest Refusal & Uncertainty:** When eligible evidence is absent for `clinicalReference` or `quiz` modes, `/ask-v2` returns `SAFETY_REFUSAL` deterministically before calling OpenAI.
5. **No Fake AI:** Static/templated views (e.g., `TeachMeView`) must never masquerade as live LLM output or carry an `AI_GENERATED` badge when no model call occurs.

---

## 2. Retrieval & Provenance Lifecycle
Each retrieved `RetrievalResult` carries an `ImmutableProvenanceSnapshot`:
- `sourceId`, `title`, `sourceType`, optional `edition`/`chapter`/`page`/`url`
- `legalClearance`: `"CLEARED"` required for clinical citation eligibility
- `verificationStatus`: `"PUBLISHED"` required for clinical citation eligibility
- `versionLifecycle`: `"CURRENT"` required (must reject `"SUPERSEDED"`, `"WITHDRAWN"`, `"UNDER_REVIEW"`)
- Optional `expiresAt` (ISO date string): if present and in the past relative to request time, the chunk is **ineligible** for retrieval/citation.

### Retrieval Adapter Architecture (Phase 2)
- Pure deterministic keyword/token retrieval module: `backend/askai/knowledgeRetrieval.ts`
- Wired into `backend/server.js` via `createAskV2Route(openai, getRetrievalContext)` where `getRetrievalContext(query)` retrieves eligible chunks from the backend-configured approved corpus (empty by default until cleared, human-verified, non-expired records are loaded—never pulling unverified raw dumps or `mockRetrieval.ts` in production).
- Preserves strict separation: `mockRetrieval.ts` remains **test-only** (`productionEligible: false`).

---

## 3. Structured Outputs & Client Persistence
- **AskAI V2 (`POST /ask-v2`)**: strict OpenAI `json_schema` `ResponseEnvelope` (`answer`, `citations`, optional `quiz`, `isComplete`, `completionStatus`, `evidenceState`).
- **AskAI Legacy Persistence Fix (`TD-01`)**: Legacy `/ask` fallback in `app/(tabs)/askai.tsx` must persist `{ ...aiMessage, content: fullText, createdAt: serverTimestamp() }` (never `content: ""`).
- **Quiz Parsing (`TD-10`)**: Shared pure parser/validator helper (`utils/api/quizParser.ts` or in `utils/api/askaiV2.ts`) validates strict 4-option MCQ schema (no brittle `lastIndexOf("}")` slicing).
