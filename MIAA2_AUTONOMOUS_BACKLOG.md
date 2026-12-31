# MIAA 2.0 — AUTONOMOUS BACKLOG

**Project:** `E:\NursesAI` | **Updated:** 2026-12-31

| ID | Domain | Description | Priority | Status | Evidence / Next Action |
|---|---|---|---|---|---|
| `B-001` | B / E | Fix missing `subjectId` on `recordAttempt` in `app/practice-session.tsx` & add `isAdaptiveSession="true"` powered by M5 `selectAdaptiveQuestions` | P1 (Data Integrity) | **VERIFIED** | 23/23 Jest (300/300), 0 TS, 0 ESLint |
| `B-002` | B / E | Make M5 Adaptive Study Plan recommendations actionable (direct concept/mode launch buttons) in `app/(tabs)/practice.tsx` | P1 (Core Journey) | **VERIFIED** | 23/23 Jest (300/300), 0 TS, 0 ESLint |
| `B-003` | G / H | Add navigation entries in `app/settings.tsx` to Working Nurse CPD Hub and RBAC-gated Clinical Review Queue | P2 (Discoverability) | **VERIFIED** | 23/23 Jest (300/300), 0 TS, 0 ESLint |
| `B-004` | B | Build full timed NORCET mock exam simulator mode with countdown timer, palette, mark-for-review, clear, manual/auto submit, recovery & subject/provenance breakdown | P2 (Feature) | **VERIFIED** | `data/practice/mockExamEngine.ts`, `app/mock-exam.tsx`, `__tests__/mock-exam-engine.test.ts` (24/24 Jest, 305/305) |
| `B-005` | H | Migrate M3 Firestore audit/version arrays to subcollections before high-volume scale | P3 (Scale) | **READY** | Low urgency until staging enabled |
| `B-006` | H | Add `legalClearance` field to `NORCET_QUESTION` review items & enforce on approve/publish | P3 (Governance) | **VERIFIED** | `backend/review/contracts.ts`, `reviewService.ts`, `__tests__/mock-exam-engine.test.ts` |
| `B-007` | I | Add rendered RN component/E2E tests once `@testing-library/react-native` approved | P3 (Testing) | **BLOCKED** | Requires owner approval to install dependency |
| `B-008` | H / I | Live staging Firestore & Java emulator security rules verification | P1 (External) | **BLOCKED** | Missing `FIREBASE_SERVICE_ACCOUNT`, `FIREBASE_PROJECT_ID`, and `java` |
| `B-009` | I | Physical Android device validation via `adb` | P2 (External) | **BLOCKED** | `adb` / device absent |
| `B-010` | H | Qualified human clinical review of 26 PubMed chunks, 227 questions, 6 CPD modules | P1 (Clinical) | **BLOCKED** | Requires qualified human reviewers |
