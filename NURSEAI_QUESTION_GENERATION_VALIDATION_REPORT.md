# NURSEAI — QUESTION GENERATION VALIDATION REPORT

**Date:** 2026-12-31 | **Pipeline:** `evidenceBackedPipeline.ts`

- Pattern Engine + RAG contract keeps structure (`PatternGenerationBrief`) decoupled from authoritative clinical evidence.
- **Synthetic-data integration tests (`PASS`):**
  - Valid pattern + approved evidence → `GENERATED_FOR_REVIEW`, `AI_GENERATED`, `REVIEW_REQUIRED`, `published: false`.
  - Unreviewed/insufficient evidence → `INSUFFICIENT_EVIDENCE` safe refusal.
  - Conflicting evidence → `potentialConflict: true`, `conflictNote` surfaced.
  - Exact duplicate against 227-Q bank → rejected.
  - Malformed distractor schema (`optionIndex === correctOptionIndex` / wrong count) → rejected.
  - Missing citations → blocked by `isGovernanceCompliantForReview()`.
- **Answer-position monitoring:** Tracked per run via `answerPositionDistribution` without forcing artificial equality.
