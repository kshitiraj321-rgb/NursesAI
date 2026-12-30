# NURSEAI — RAG OPERATIONAL VALIDATION REPORT

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Scope:** Honest separation of local, staging, live external-source, end-to-end, human-review, and blocked evidence.

---

## 1. Evidence Classification Summary

| Category | Items |
|---|---|
| **Locally verified** | `tsc` (0 errors), ESLint (`--max-warnings 0`), Jest (**16/16 suites, 246/246 tests**), hardened file KnowledgeStore concurrency/corruption/recovery, Firestore adapter unit double, PubMed retry/backoff & non-zero CLI exit, AskAI V2 empty-corpus refusal & `missingEvidence: true`, NORCET 3-distractor validator & 227-Q dedupe, `FeedbackBanner.tsx` distractor rendering |
| **Live external-source verified (OpenAI only)** | `api.openai.com` DNS resolved; live `gpt-4.1-mini` AskAI V2 conflict response (2023 vs 2025 synthetic fixtures) & live `gpt-4.1-mini` NORCET generation (`optionIndex` `1, 2, 3`) |
| **Staging verified** | **NONE** — no staging Firebase Admin credentials present (`processStagingKeysPresent: []`) |
| **End-to-end verified (real external source → storage → AskAI/NORCET)** | **NONE** — blocked by NCBI PubMed DNS (`EAI_AGAIN`) and empty approved corpus |
| **Human review pending** | All 64 topics, 128 concepts, 227 practice questions, and all AI-generated questions (`REVIEW_REQUIRED`) |
| **Blocked by external dependencies** | (1) Live staging Firestore validation, (2) Real PubMed ingestion (`EAI_AGAIN`), (3) Live Android device visual check of `FeedbackBanner.tsx` (`adb`/emulator absent) |

---

## 2. Companion Reports

- [NURSEAI_FIRESTORE_STAGING_VALIDATION_REPORT.md](file:///E:/NursesAI/NURSEAI_FIRESTORE_STAGING_VALIDATION_REPORT.md)
- [NURSEAI_PUBMED_INGESTION_VALIDATION_REPORT.md](file:///E:/NursesAI/NURSEAI_PUBMED_INGESTION_VALIDATION_REPORT.md)
- [NURSEAI_ASKAI_END_TO_END_VALIDATION_REPORT.md](file:///E:/NursesAI/NURSEAI_ASKAI_END_TO_END_VALIDATION_REPORT.md)
- [NORCET_GENERATION_END_TO_END_VALIDATION_REPORT.md](file:///E:/NursesAI/NORCET_GENERATION_END_TO_END_VALIDATION_REPORT.md)
- [NURSEAI_RAG_OPERATIONAL_CERTIFICATION.md](file:///E:/NursesAI/NURSEAI_RAG_OPERATIONAL_CERTIFICATION.md)
