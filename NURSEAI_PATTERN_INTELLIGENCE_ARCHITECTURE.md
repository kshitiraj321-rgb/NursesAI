# NURSEAI — PATTERN INTELLIGENCE ARCHITECTURE

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Schema / Engine Version:** `1.0.0`

## Architectural Separation

```text
NORCET Pattern Engine  (backend/norcet/patternEngine.ts)  ──►  PatternGenerationBrief
   (exam structure only — ZERO RAG/AskAI imports)                        │
                                                                         ▼
Nursing Knowledge RAG  (backend/rag/*)  ──────────────────────►  NORCET Generator
   (approved authoritative evidence chunks)                       (generationPipeline.ts)
                                                                         │
                                                                         ▼
                                                                 Quality Validator
                                                                  (questionGenerator.ts)
                                                                         │
                                                                         ▼
                                                                 Clinical Governance
                                                                 (REVIEW_REQUIRED -> HUMAN_VERIFIED -> PUBLISHED)
```

## Generation Contract (`PatternGenerationBrief`)

- `patternProfileVersion`, `datasetHashSha256`
- `targetSubjectId`, `targetTopicId`, `targetConceptId`
- `questionFormat`, `difficultyTarget`, `cognitiveDemand`
- `clinicalScenarioPattern`, `distractorConstructionGuidance[]`
- `provenanceNote: "STRUCTURAL_GUIDANCE_ONLY_NO_CLINICAL_FACTS"`

## Guarantees
- Zero imports from `backend/rag/*` or `backend/askai/*`.
- Strictly read-only on `data/practice/questions.json` (never mutates historical records).
- Pure deterministic heuristics — no fabricated AI inference or predictive accuracy claims.
