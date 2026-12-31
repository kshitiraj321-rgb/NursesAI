# MIAA — INTEGRATION REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31

## Cross-System Integration Map
- **M1 → M2:** `patternEngine.ts` feeds `PatternGenerationBrief` (structure only) into `evidenceBackedPipeline.ts` (zero circular imports).
- **M2 → M3:** `backend/server.js` awaits read-only seeding of `REVIEW_REQUIRED` chunks from `knowledgeStore` into the M3 clinical review queue (`reviewStore`).
- **M3 → Production Retrieval:** Unreviewed (`REVIEW_REQUIRED`) and `REJECTED` items remain strictly excluded (`includeReviewRequired: false`).
- **M4 → M5:** `computeStudentPerformanceSnapshot()` feeds `buildAdaptiveRecommendations()` and `selectAdaptiveQuestions()` with owner-isolated Gen 2 records and explicit `INSUFFICIENT_DATA` guards.
- **M5 → M7:** `deriveProvenanceLabel()` distinguishes `OFFICIAL_PYQ`, `HUMAN_VERIFIED`, and `REVIEW_REQUIRED_AI` questions.
- **M8:** All 9 deterministic calculators exported through `utils/calculators/index.ts` using the single `CalcResult` contract.
- **M9:** `data/professional/cpdCatalog.ts` enforces `verificationStatus: "REVIEW_REQUIRED"` and `published: false` on all working-nurse modules.
- **Gen 1 / Gen 2 Boundaries:** `quizResults` vs `attempts`, `mistakeBank` vs `mistakes`, `topicProgress` vs `mastery` remain strictly separated.
