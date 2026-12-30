# NURSEAI — FUNCTIONAL TEST REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Verdict:** **`PASS`** (local automated) / **`BLOCKED`** (physical device & live staging)

| Check | Command / Scope | Exit Code | Result |
|---|---|---|---|
| TypeScript | `npx tsc --noEmit` | `0` | 0 errors |
| ESLint | Modified app, backend, RAG, NORCET, and test files (`--max-warnings 0`) | `0` | 0 errors, 0 warnings |
| Jest Full Suite | `npm test` (`--testPathIgnorePatterns=emulator-tests`) | `0` | **17/17 suites, 249/249 tests passed** (11.094s) |
| Firestore Rules Emulator | Prior Phase 5.1C (`emulator-tests/`) | `0` (prior) | **12/12 passed** (Java not on PATH in current shell) |
| Live OpenAI AskAI V2 Conflict | `gpt-4.1-mini` (synthetic 2023 vs 2025) | `0` | Acknowledged both sources & dates, emitted `CIT-` citations & `envelope.conflict` |
| Live OpenAI NORCET Generation | `gpt-4.1-mini` (synthetic fixture vs 227 Qs) | `0` | 1 accepted (`optionIndex` 1/2/3), `REVIEW_REQUIRED`, `published: false` |
| PubMed CLI | `scripts/ingest-pubmed.ts "nursing hand hygiene"` | Non-zero | `INACCESSIBLE_SOURCE` (`attempts: 3`, `EAI_AGAIN`) |
