# NURSEAI — RAG OPERATIONAL STATUS REPORT

**Date:** 2026-12-31

| Component | Status | Evidence |
|---|---|---|
| PubMed Live Ingestion | **Genuine external-data tested (`PASS`)** | 6 real NLM PubMed docs / 26 chunks ingested (`REVIEW_REQUIRED`) |
| Offline Document Ingestor | **Locally tested (`PASS`)** | Provenance, dedupe, path guard & loud error propagation verified |
| Local File KnowledgeStore | **Locally tested (`PASS`)** | Lockfile, reload/merge, `.bak` quarantine verified |
| Staging Firestore Store | **BLOCKED** | No staging Firebase Admin credentials configured (`envKeysPresent: []`) |
| Retrieval Governance Gate | **Genuine external-data tested (`PASS`)** | `0` prod leaks / `26` excluded while `REVIEW_REQUIRED` |
| Human Clinical Review | **PENDING** | 0/26 PubMed chunks & 0/227 questions promoted to `PUBLISHED` |
