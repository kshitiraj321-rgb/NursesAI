# MIAA 2.0 — TECHNICAL DEBT REGISTER

**Updated:** 2026-12-31

| ID | Area | Severity | Description | Status |
|---|---|---|---|---|
| `B-005` | M3 Firestore | Medium | Audit/version arrays stored per-item (1 MiB doc limit) — move to subcollections pre-scale | READY |
| `TD-MOCK-01` | Mock Exam | Low | Post-submit answer-by-answer explanation review drawer in `app/mock-exam.tsx` | **VERIFIED** |
| `TD-M3-03` | Testing | Low | Edge assertions for `publishItem` citations, `RESTRICTED` clearance, cross-actor idempotency | **VERIFIED** |
| `B-007` | Testing | Medium | Install `@testing-library/react-native` (owner approval) for rendered RN UI tests | BLOCKED |
| `TD-M10-01` | Rate Limit | Low | Upstash Redis credentials needed for multi-instance distributed rate limiting | BLOCKED |
