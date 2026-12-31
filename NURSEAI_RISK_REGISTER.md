# NURSEAI — PROGRAMME RISK REGISTER

**Project:** `E:\NursesAI` | **Date:** 2026-12-30

| ID | Risk | Likelihood | Impact | Mitigation | Owner / Gate |
|---|---|---|---|---|---|
| **R-01** | Undefined Tailwind tokens (667 usages) break visual contrast/surfaces on Android | High | High | Map all semantic tokens to unified dark palette in `tailwind.config.js` + verify on real Android runtime (Phase 5.6/5.7) | Frontend / Phase 5.6 |
| **R-02** | Misleading `HomeScreen` readiness metrics (`quizResults` sessions labeled as questions) | High | High | Switch Readiness Meter strictly to canonical Gen 2 `practiceRepository` (ADR-003) | Learning Systems / Phase 5.6 |
| **R-03** | Legacy Gen 1 users see `0` mistakes/mastered on Gen 2 screens | Medium | Medium | Preserve `mistakeBank` & `quizResults`; add clearly labeled read-only historical view link without fabricating `conceptId`s | Data / Phase 5.6 |
| **R-04** | Empty `APPROVED_PRODUCTION_CORPUS` causes `/ask-v2` `quiz` & `clinicalReference` to return `SAFETY_REFUSAL` | Certain (current) | Medium | Keep honest refusal until Phase 6/7 human-reviewed corpus is approved and indexed | AI/RAG / Phase 7 |
| **R-05** | Single-instance in-memory rate limiter resets on restart / not distributed | Medium | Medium | Documented temporary safeguard; upgrade to Redis/API gateway before horizontal scaling (Phase 5.8) | Backend / Phase 5.8 |
| **R-06** | Android runtime & physical device tests not yet executed (`adb`/`emulator` absent) | High | High | Install Android SDK/AVD or test on physical device in Phase 5.7 | QA / Phase 5.7 |
| **R-07** | Large uncommitted working tree (Phases 1–5.3) risks accidental overwrite | Medium | High | Preserve all files; recommend user-approved clean Git checkpoint commit before Phase 5.6 | Coordinator |
| **R-08** | Production `firestore.rules` not yet deployed (local emulator verified 12/12) | Certain (current) | High | Keep deployment explicitly approval-gated until staging smoke test finishes | Security / Phase 5.8 |
| **R-09** | File-backed `KnowledgeStore` lost updates & JSON corruption | Low (local) | Low | **Mitigated:** lockfile + reload/merge + `.bak` quarantine + transactional `createFirestoreKnowledgeStore` added; live staging Firestore pending creds | AI/RAG / Staging |
| **R-10** | *(Resolved locally)* PubMed live ingestion succeeded (`34.107.134.59`, 6 real docs, 26 `REVIEW_REQUIRED` chunks) | Low | Low | Keep staging cron retry/backoff & non-zero exit codes active in case of transient `EAI_AGAIN` | AI/RAG / Closed (local) |
| **R-11** | `conflictNote` dropped in `/ask-v2` & NORCET `incorrectOptionExplanations` len 3 vs 4 | Low | Low | **Resolved & live-verified** (`gpt-4.1-mini`, 246/246 tests) | AI/RAG / Closed |
| **R-12** | No staging Firebase Admin credentials or Java runtime available locally for live `firestoreKnowledgeStore` verification | Certain (local) | High | Keep Firestore staging gate `BLOCKED` until isolated staging credentials are provisioned | Backend / Staging |
| **R-07** | *(Resolved)* Large uncommitted working tree committed & synced in logical conventional commits | Low | Low | Clean working tree pushed to `origin/main` (zero secrets, backups preserved) | Coordinator / Closed |
| **R-13** | 227-Q dataset exhibits answer-key bias (`A: 79, B: 67, C: 59, D: 22`) and longest-option cue (`32.6%`) | Certain (dataset) | Medium | Documented by Pattern Engine; future NORCET generator must randomize `correctOptionIndex` and balance option length | NORCET / M2 |
