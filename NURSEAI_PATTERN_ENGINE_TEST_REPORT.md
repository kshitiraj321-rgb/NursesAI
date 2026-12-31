# NURSEAI — PATTERN ENGINE TEST REPORT

**Date:** 2026-12-31 | **Test Suite:** [__tests__/pattern-engine.test.ts](file:///E:/NursesAI/__tests__/pattern-engine.test.ts)

## Covered Assertions (6 tests)
1. Analyses all **227** real questions (`invalidRecords: 0`, `uniqueSubjects: 7`, `uniqueNormalizedStems: 226`, `exactDuplicateStems: 1`) with **zero source mutation**.
2. Repeated analysis is bit-for-bit deterministic and matches saved `NURSEAI_PATTERN_DATASET_PROFILE.json` SHA-256 hash.
3. Invalid records and missing metadata handled safely (`UNKNOWN_SUBJECT`, `invalidRecords: 2`).
4. Explicit, derived, inferred (`[]`), and unknown provenance buckets verified.
5. `buildPatternGenerationBrief()` contract verified (`STRUCTURAL_GUIDANCE_ONLY_NO_CLINICAL_FACTS`).
6. Static import check confirms **zero** dependencies on `backend/rag/` or `backend/askai/`.

*(Final `tsc`, ESLint, and Jest exit codes recorded in completion summary and commit verification.)*
