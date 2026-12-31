# MIAA 2.0 — TECHNICAL DEBT REGISTER

**Updated:** 2026-12-31

| ID | Area | Severity | Description | Status |
|---|---|---|---|---|
| `B-005` | M3 Firestore | Medium | Audit/version arrays stored per-item (1 MiB doc limit) — move to subcollections pre-scale | READY |
| `TD-MOCK-01` | Mock Exam | Low | Add optional post-submit question-by-question answer & explanation review drawer in `app/mock-exam.tsx` | READY |
| `B-007` | Testing | Medium | Install `@testing-library/react-native` (owner approval) for rendered RN UI tests | BLOCKED |
| `TD-M3-03` | Testing | Low | Expand edge assertions for `AC-M3-008` (publish citation), `AC-M3-017` (`RESTRICTED`/publish), `AC-M3-018` (actor/permission scope) | READY |
| `TD-M10-01` | Rate Limit | Low | Upstash Redis credentials needed for multi-instance distributed rate limiting | BLOCKED |
