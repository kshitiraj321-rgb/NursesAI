# MIAA 2.0 — CRITIQUE FINDINGS

**Updated:** 2026-12-31

## Resolved Defects (Wave 1 + Native Swarm Wave 2)
- **[HIGH — Security] Fail-open `question.legalClearance` check** → **FIXED**.
- **[HIGH — Data Integrity] B-005 subcollection write silently orphaned legacy audit/version records** → **FIXED** (transactional backfill + null-safe sort).
- **[HIGH — Content] 161/227 orphaned `topicId`/`conceptId` links** → **FIXED** (`QUESTION_MAPPING_AUDIT.json`, 0 orphans).
- **[MEDIUM — Governance UX] Self-study toggle flipped `REVIEW REQUIRED` pill to `REVIEWED`** → **FIXED**.
- **[MEDIUM — Concurrency] Unlocked `promotePublishedChunk` race** → **FIXED** (`TD-RAG-LOCK-01` atomic locked `promoteChunk`).
- **[MEDIUM — Baseline Drift] `pattern-engine.test.ts` & `NURSEAI_PATTERN_DATASET_PROFILE.json` after 32 subject reclassifications** → **FIXED** (regenerated profile, updated `uniqueSubjects` assertion to `11`).
- **[LOW — Lint] 5 `import/first` warnings in `__tests__/backend-concurrency-and-migration.test.ts`** → **FIXED** (0 errors, 0 warnings).
- **[LOW — Strict Mode] `handleNavigateTo` ref mutation inside state updater** → **FIXED**.
- **[LOW — Compatibility] `fetchAskAIV2([], ...)` threw before envelope validation** → **FIXED**.

## Open Non-Blocking Notes & External Blockers
- `app/(tabs)/practice.tsx:63`: intentional `// eslint-disable-next-line react-hooks/exhaustive-deps` for `storeVersion` invalidation of singleton repository.
- External blockers: `B-007`, `B-008`, `B-009`, `B-010`, `TD-M10-01`, and owner-managed Android production keystore.
