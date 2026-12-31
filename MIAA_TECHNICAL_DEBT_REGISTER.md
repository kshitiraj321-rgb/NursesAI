# MIAA — TECHNICAL DEBT REGISTER

**Project:** `E:\NursesAI` | **Date:** 2026-12-31

| ID | Area | Severity | Description | Recommended Next Action |
|---|---|---|---|---|
| TD-M3-01 | Firestore scale | Medium | M3 stores audit events & version snapshots as single-document arrays (1 MiB limit). | Migrate to subcollections before high-volume production scale. |
| TD-M3-02 | Governance | Low | `NORCET_QUESTION` review items lack a dedicated `legalClearance` field. | Add optional `legalClearance` to question review items. |
| TD-M3-03 | Testing | Low | Narrower test assertions on `AC-M3-008` (publish citation), `AC-M3-017` (`RESTRICTED`/publish), `AC-M3-018` (actor/permission scope). | Add targeted assertions in next M3 hardening pass. |
| TD-M4-01 | UI integration | Medium | `context/IntelligenceContext.tsx` still computes Gen 1 heuristics from `quizResults`. | Progressively wire `data/intelligence/performanceEngine.ts` and `adaptiveEngine.ts` into `Progress` & `Practice` screens without breaking Gen 1 views. |
| TD-M6-01 | UI testing | Medium | No automated RNTL/Playwright component tests for `app/clinical-review.tsx` or new calculator screens. | Add automated UI/E2E coverage once test harness is configured. |
| TD-M8-01 | Toolbox UI | Low | Pure calculator functions `bmi.ts`, `fluid_balance.ts`, and `dosage.ts` are implemented and tested; dedicated Expo screens can be added next. | Add `app/toolbox/bmi.tsx`, `fluid-balance.tsx`, and `dosage.tsx` using `stitchTheme`. |
| TD-M10-01 | Rate limiting | Low | Local dev falls back to in-memory rate limiter when Upstash Redis env vars are absent. | Provision Upstash Redis for staging/production multi-instance deploys. |
