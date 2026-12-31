# MIAA 2.0 — TECHNICAL DEBT REGISTER

**Updated:** 2026-12-31

| ID | Area | Severity | Description | Status |
|---|---|---|---|---|
| `B-005` | M3 Firestore | Medium | Audit/version subcollections + transactional legacy backfill | **VERIFIED (LOCAL)** |
| `TD-CONTENT-01` | Question Bank | High | Repair 161/227 orphaned `topicId`/`conceptId` links | **VERIFIED** |
| `TD-CONTENT-02` | Practice Modes | High | Seed `CONCEPT_CHECK` & `MNEMONIC_RECALL` (24+24 `REVIEW_REQUIRED` drafts) | **VERIFIED** |
| `TD-RAG-LOCK-01` | Backend RAG | Medium | Locked atomic `promoteChunk` on `createFileKnowledgeStore` | **VERIFIED** |
| `TD-M3-TX-01` | M3 Firestore | Medium | Subcollection reads via `ftx.get(query)` | **VERIFIED (LOCAL)** |
| `TD-HASH-01` | M3 Governance | Medium | Strict 64-hex SHA-256 `contentHash` on new/ingested items | **VERIFIED** |
| `TD-ASK-MIG-01` | AskAI | High | Migrate `dailytopics.tsx` & `quiz.tsx` to `fetchAskAIV2` | **VERIFIED** |
| `TD-RELEASE-01` | Android Release | High | `blockedPermissions`, `eas.json` staging, signing guide (owner keystore pending) | **CONFIG READY** |
| `TD-MOCK-01` | Mock Exam | Low | Post-submit answer-by-answer explanation review drawer | **VERIFIED** |
| `TD-M3-03` | Testing | Low | Edge assertions for governance & cross-actor idempotency | **VERIFIED** |
| `B-007` | Testing | Medium | Install `@testing-library/react-native` (owner approval) | BLOCKED |
| `TD-M10-01` | Rate Limit | Low | Upstash Redis credentials for distributed rate limiting | BLOCKED |
