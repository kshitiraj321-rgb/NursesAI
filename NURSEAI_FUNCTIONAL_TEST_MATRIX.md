# NURSEAI — FUNCTIONAL TEST MATRIX

**Date:** 2026-12-31 | **Test Suite:** `npm test -- --silent` (**34/34 suites, 390/390 tests passed**)

| Feature / Journey | Verification Level | Evidence |
|---|---|---|
| TypeScript compilation (`tsc --noEmit`) | **Verified** | Exit 0 (0 errors) |
| ESLint across `app components context data hooks utils backend __tests__` | **Verified** | 189 files, **0 errors**, 5 pre-existing `import/first` warnings |
| AuthContext race guard & login validation | **Verified** (unit/static) / **Not verified** (live Firebase) | `login-screen.test.ts`, `foundation-ux-hardening.test.ts` |
| AskAI V2 client (`conflict`, timeouts, sanitization, no `/ask` fallback) | **Verified** (unit) / **Not verified** (live UI + OpenAI) | `askai-v2-client.test.ts`, `askaiV2.test.ts`, `askV2.test.ts` |
| Legacy `POST /ask` deprecation (`410 Gone`) | **Verified** (static) / **Partially verified** (no HTTP server boot in Jest) | `backend/server.js` |
| Quiz & Daily Topics V2 migration + save errors + percentage celebration | **Verified** (unit/static) / **Not verified** (device E2E) | `legacy-ask-migration.test.ts`, `quiz.tsx`, `dailytopics.tsx` |
| NORCET 227-Q taxonomy repair (0 orphans, 0 hierarchy mismatches) | **Verified** | `question-bank-integrity.test.ts`, `pattern-engine.test.ts`, `QUESTION_MAPPING_AUDIT.json` |
| `CONCEPT_CHECK` & `MNEMONIC_RECALL` draft modes (24 + 24 seeds) | **Verified** (data/repo) / **Not verified** (rendered UI) | `learning-modes.test.ts`, `modeSeeds.json` |
| Timed Mock Exam (seeded shuffle, recovery persistence, per-question time) | **Verified** (unit/static) / **Not verified** (device E2E) | `mock-exam-engine.test.ts`, `miaa2-security-and-mock-audit.test.ts` |
| Student Intelligence (M4/M5, `usePracticeStoreVersion`, Gen 1/Gen 2 split) | **Verified** | `miaa-m4-m5-m8-m9.test.ts`, `domain-completeness-fixes.test.ts` |
| Calculators (9/9 deterministic math + stale result cleared on edit) | **Verified** (unit/static) / **Not verified** (device E2E) | `calculators.test.ts` |
| Working Nurse CPD Hub (6 unaccredited drafts + per-user log reset) | **Verified** (static) / **Not verified** (device E2E) | `professional-hub.tsx` |
| Clinical Governance (RBAC, SHA-256, `legalClearance`, B-005, `TD-RAG-LOCK-01`, `TD-M3-TX-01`) | **Verified** (unit/mock) / **Not verified** (Java emulator / staging) | `milestone3-clinical-review.test.ts`, `backend-concurrency-and-migration.test.ts`, `backend-security-governance.test.ts` |
| Rendered RN components / Physical Android APK / Live Firestore rules | **Not verified** | Blocked by `B-007`, `B-008`, `B-009` |
