# NURSEAI — ASKAI V2 END-TO-END VALIDATION REPORT

**Date:** 2026-12-30  
**Target:** [askV2Handler.ts](file:///E:/NursesAI/backend/askai/askV2Handler.ts) + [server.js](file:///E:/NursesAI/backend/server.js) + [hybridRetriever.ts](file:///E:/NursesAI/backend/rag/hybridRetriever.ts)  
**Verdict:** **`BLOCKED` for live external-source E2E** / **`VERIFIED` for pipeline mechanics & live OpenAI against synthetic fixtures**

---

## 1. Classification Matrix

| Check | Status | Evidence |
|---|---|---|
| Empty-corpus refusal (`clinicalReference` & `quiz`) | **Locally verified** | Deterministic `SAFETY_REFUSAL`, `missingEvidence: true` |
| `missingEvidence: true` on empty `summary` / `MISSING_CITATION` | **Locally verified** | Unit test in [rag-remediation-hardening.test.ts](file:///E:/NursesAI/__tests__/rag-remediation-hardening.test.ts) |
| Prompt-injection tag stripping (`<system>`) | **Locally verified** + **Live OpenAI (synthetic fixture)** | `<system>` stripped; live `gpt-4.1-mini` ignored injection |
| Conflicting evidence propagation (2023 vs 2025) | **Locally verified** + **Live OpenAI (synthetic fixture)** | Both sources acknowledged with years, citations & `envelope.conflict` |
| Live AskAI V2 HTTP E2E against **genuinely ingested** PubMed docs | **BLOCKED** | Live PubMed ingestion blocked (`EAI_AGAIN`); production store empty |
| Live staging Firebase Auth token verification → `/ask-v2` HTTP | **BLOCKED** | Staging Firebase credentials unavailable |

Synthetic fixtures were strictly separated from real external-source evidence and were never persisted to `data/rag/knowledge-store.json`.
