# NURSEAI — ASKAI V2 CONFLICT HANDLING REPORT

**Date:** 2026-12-30  
**Priority:** P1  
**Overall Verdict:** **`VERIFIED`** *(conflict metadata propagated end-to-end, unit-tested, and live-verified with `gpt-4.1-mini` against synthetic conflicting fixtures)*

---

## 1. Root Cause Fixed

Previously, `retrieveHybrid()` detected `potentialConflict` and produced `conflictNote`, but `getApprovedAskV2Context()` in [server.js](file:///E:/NursesAI/backend/server.js) mapped only `response.results` and discarded the conflict metadata before calling `createAskV2Route()`. Additionally, `askV2Handler.ts` used a static `(Production Eligible: false)` header and left `evidenceState.missingEvidence: false` on empty `summary` / `MISSING_CITATION` responses.

---

## 2. Exact Changes

- **[contracts.ts](file:///E:/NursesAI/backend/askai/contracts.ts):** Added optional `publicationDate` to `ImmutableProvenanceSnapshot`, added `RetrievalConflictMeta` & `RetrievalContextBundle`, and added optional `conflict?: RetrievalConflictMeta` to `ResponseEnvelope`.
- **[askV2Handler.ts](file:///E:/NursesAI/backend/askai/askV2Handler.ts):**
  - Accepts `RetrievalResult[]` (backward-compatible) or `RetrievalContextBundle`.
  - Includes dynamic `Eligible Chunks: X/Y`, source `title`, and `publicationDate` in retrieval context lines.
  - Injects a mandatory `EVIDENCE CONFLICT DETECTED` directive when `potentialConflict === true`, instructing the model to report both positions with source titles/dates and not silently pick one source or fabricate a recommendation.
  - Returns `conflict: { potentialConflict: true, conflictNote }` in the response envelope.
  - Sets `evidenceState.missingEvidence = true` when `currentContext.length === 0` or `completionStatus === "MISSING_CITATION"`.
- **[server.js](file:///E:/NursesAI/backend/server.js):** `getApprovedAskV2Context()` now returns `{ results, potentialConflict, conflictNote }` and forwards `publicationDate`.

---

## 3. Verification Evidence

- **Unit Test ([rag-remediation-hardening.test.ts](file:///E:/NursesAI/__tests__/rag-remediation-hardening.test.ts)):** `PASS` — verified `EVIDENCE CONFLICT DETECTED`, `Date: 2024`, `Source: WHO IPC Guideline`, `envelope.conflict`, and `missingEvidence: true` on empty `summary`.
- **Live OpenAI Execution (`gpt-4.1-mini`, synthetic conflicting fixtures `SRC_A` 2023 vs `SRC_B` 2025):**
  - Response explicitly acknowledged both positions with years (`2023` vs `2025`).
  - Returned both citations (`CIT-1798654296159-1`, `CIT-1798654296159-2`) with `publicationDate` preserved.
  - Returned `conflict: { potentialConflict: true, conflictNote: "Sources conflict: recommended vs contraindicated." }`.
- **Note:** Production knowledge store remains empty (`0` approved production chunks).
