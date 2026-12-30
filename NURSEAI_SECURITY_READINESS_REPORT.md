# NURSEAI — SECURITY READINESS REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31 | **Verdict:** **`PASS WITH CONDITIONS`**

- **Firestore rules ([firestore.rules](file:///E:/NursesAI/firestore.rules)):** Per-collection UID/payload ownership, append-only `attempts`/`quizResults`/`messages`/`feedback`, explicit default-deny (`match /{document=**}`). Previously verified **12/12** on local emulator. Production deployment remains approval-gated.
- **RAG collections (`ragSources`, `ragDocuments`, `ragChunks`):** Admin-SDK only; client access denied by default-deny rules.
- **Backend API & rate limiting:** Firebase Bearer token check (`verifyToken`), 30s request timeout, `sanitizeErrorMessage`, Upstash distributed limiter auto-selected when env vars exist (falls back to single-instance in-memory limiter).
- **Prompt-injection protection:** `isolateRetrievedEvidence()` strips `<system>` and `<retrieved_evidence>` tags and wraps evidence as untrusted XML data.
- **Secret management:** Zero real secrets in working tree; `.env` & `backend/.env` gitignored; PubMed CLI redacts token/key query parameters.
- **Condition:** Live staging Firebase Admin + Upstash Redis credentials not yet provisioned.
