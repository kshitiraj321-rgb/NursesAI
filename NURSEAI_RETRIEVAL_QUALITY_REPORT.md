# NURSEAI — RETRIEVAL QUALITY REPORT

**Date:** 2026-12-31 | **Store Tested:** Real `data/rag/knowledge-store.json` (6 PubMed docs, 26 chunks)

- **Production governance gate (`includeReviewRequired: false`):**
  - Query: `"hand hygiene multimodal"`
  - Result: **`0` eligible results, `26` excluded** — unreviewed live PubMed abstracts **cannot** leak into AskAI V2 or clinical answers.
- **Internal reviewer mode (`includeReviewRequired: true`):**
  - Query: `"hand hygiene multimodal"`
  - Result: Top 3 chunks `pubmed_43255898_8f419f14_c0..c2` (`score: 1.0`, `status: "REVIEW_REQUIRED"`).
- **Conflict surfacing & refusal:** Verified in `milestone2-rag-integration.test.ts` (synthetic conflicting sources) and prior live `gpt-4.1-mini` test (2023 vs 2025).
