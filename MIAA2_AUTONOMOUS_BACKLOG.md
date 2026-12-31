# MIAA 2.0 — AUTONOMOUS BACKLOG

**Project:** `E:\NursesAI` | **Updated:** 2026-12-31

| ID | Domain | Description | Priority | Status | Evidence / Next Action |
|---|---|---|---|---|---|
| `B-001` | B / E | Fix `subjectId` on `recordAttempt` & wire adaptive sessions | P1 | **VERIFIED** | 33/33 Jest (386/386), 0 TS |
| `B-002` | B / E | Actionable M5 Adaptive Study Plan buttons in `practice.tsx` | P1 | **VERIFIED** | 33/33 Jest (386/386), 0 TS |
| `B-003` | G / H | Settings links to CPD Hub & RBAC Clinical Review Queue | P2 | **VERIFIED** | 33/33 Jest (386/386), 0 TS |
| `B-004` | B | Timed NORCET mock exam simulator + recovery + history + timing | P2 | **VERIFIED** | `mockExamEngine.ts`, `app/mock-exam.tsx` |
| `B-005` | H | Migrate M3 audit/version arrays to subcollections + legacy backfill | P2 | **VERIFIED (LOCAL)** | `reviewStore.ts`, `backend-concurrency-and-migration.test.ts` |
| `B-006` | H | Fail-closed `legalClearance` on review items | P2 | **VERIFIED** | `reviewService.ts`, `miaa2-security-and-mock-audit.test.ts` |
| `TD-CONTENT-01` | B / C | Repair 161 orphaned `topicId`/`conceptId` mappings in 227-Q bank | P1 | **VERIFIED** | `QUESTION_MAPPING_AUDIT.json`, `question-bank-integrity.test.ts`, regenerated `NURSEAI_PATTERN_DATASET_PROFILE.json` |
| `TD-CONTENT-02` | B / C | Populate `CONCEPT_CHECK` & `MNEMONIC_RECALL` modes (48 draft seeds) | P1 | **VERIFIED** | `modeSeeds.json` (24+24, `REVIEW_REQUIRED`/`PENDING`), `learning-modes.test.ts` |
| `TD-RAG-LOCK-01` | D / H | Lockfile-serialized atomic `promoteChunk` in `knowledgeStore.ts` | P1 | **VERIFIED** | `knowledgeStore.ts`, `server.js`, `backend-concurrency-and-migration.test.ts` |
| `TD-M3-TX-01` | H | Transactional `ftx.get(query)` reads for B-005 subcollections | P2 | **VERIFIED (LOCAL)** | `reviewStore.ts`, `backend-concurrency-and-migration.test.ts` |
| `TD-HASH-01` | H | Strict 64-hex SHA-256 `contentHash` validation for new/ingested items | P2 | **VERIFIED** | `contracts.ts`, `reviewStore.ts`, `server.js` |
| `TD-ASK-MIG-01` | D | Migrate `dailytopics.tsx` & `quiz.tsx` off legacy `/ask` to AskAI V2 | P1 | **VERIFIED** | `legacy-ask-migration.test.ts` (0 `/ask` calls remain) |
| `TD-RELEASE-01` | I | Android blockedPermissions, `eas.json` staging profile, signing guide | P2 | **CONFIG READY** | `app.json`, `eas.json`, `docs/ANDROID_RELEASE_SIGNING_GUIDE.md` (owner keystore still needed) |
| `B-007` | I | Rendered RN UI tests (`@testing-library/react-native`) | P3 | **BLOCKED** | Owner approval to install dependency |
| `B-008` | H / I | Live staging Firestore & Java emulator security rules tests | P1 | **BLOCKED** | Missing staging credentials & `java` |
| `B-009` | I | Physical Android device validation via `adb` | P2 | **BLOCKED** | `adb` / device absent |
| `B-010` | H | Human clinical review (26 chunks, 227 Qs, 48 seeds, 6 CPD drafts) | P1 | **BLOCKED** | Requires qualified human reviewers |
| `TD-M10-01` | I | Upstash Redis for multi-instance distributed rate limiting | P3 | **BLOCKED** | Missing Upstash credentials |
