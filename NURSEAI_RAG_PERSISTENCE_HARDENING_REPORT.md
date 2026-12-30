# NURSEAI — RAG PERSISTENCE HARDENING REPORT

**Date:** 2026-12-30  
**Priority:** P0  
**Overall Verdict:** **`VERIFIED WITH CONDITIONS`** *(local concurrency/corruption fixed & Firestore transactional adapter implemented and unit-tested; live cloud Firestore staging run still pending staging credentials)*

---

## 1. Persistence Options Comparison

| Option | Multi-Instance Safe? | Transactional? | New Dependencies / Infra? | Fit for NurseAI |
|---|---|---|---|---|
| **Naive JSON file** *(previous)* | No (lost updates) | No | None | Rejected |
| **Hardened JSON file** *(lockfile + merge + `.bak`)* | Single-host only | Local mutex | None | Kept for local/CLI & migration |
| **Firestore Admin SDK (`runTransaction`)** | **Yes** | **Yes** | **None** (`firebase-admin` already installed) | **Selected (smallest safe production-capable option)** |
| Postgres / `pgvector` / Qdrant | Yes | Yes | New paid infra & drivers | Deferred until vector scale requires it |

---

## 2. Exact Changes Implemented

1. **Hardened [knowledgeStore.ts](file:///E:/NursesAI/backend/rag/knowledgeStore.ts)** *(preserved as local/compatibility adapter)*:
   - Atomic inter-process lockfile (`wx` flag + stale-lock cleanup + bounded retry timeout).
   - Tracks pending mutations and **reloads-and-merges** onto the latest disk snapshot inside the lock on `save()` (prevents lost updates across concurrent instances).
   - Unique temp filename (`${resolved}.${process.pid}.${crypto.randomUUID()}.tmp`) before atomic rename (eliminates `.tmp` collisions).
   - Writes `.bak` backup on every clean save.
   - Corrupted JSON is copied to `.corrupt.<timestamp>` and fails fast with `KnowledgeStoreCorruptionError` (never silently wipes data). Explicit `allowBackupRecovery: true` recovers from `.bak`.
2. **Added [firestoreKnowledgeStore.ts](file:///E:/NursesAI/backend/rag/firestoreKnowledgeStore.ts)** *(production-capable multi-instance adapter)*:
   - Uses `db.runTransaction(...)` across server-only collections `ragSources`, `ragDocuments`, `ragChunks`.
   - Enforces idempotent duplicate skip (`contentHash`) and atomic re-versioning (`SUPERSEDED` → `CURRENT`).
   - Client access to all three collections is **blocked by default-deny** in `firestore.rules` (`match /{document=**}`); zero rules changes required.

---

## 3. Test Evidence ([rag-remediation-hardening.test.ts](file:///E:/NursesAI/__tests__/rag-remediation-hardening.test.ts))

- **Unit / Integration (`PASS`):**
  - Concurrent multi-instance file writes (`doc-0`, `doc-a`, `doc-b`) all preserved after both instances saved.
  - Malformed JSON quarantined to `.corrupt.*` and threw `KnowledgeStoreCorruptionError`.
  - Explicit `allowBackupRecovery: true` recovered valid snapshot from `.bak`.
  - Transactional Firestore adapter passed idempotent upsert, duplicate skip, and atomic re-versioning against an in-memory transactional Firestore double.
- **Unverified / Pending:**
  - Live staging Firestore execution (requires staging Firebase Admin credentials).
  - Live production store migration (`data/rag/knowledge-store.json` does not exist; no data migrated).
