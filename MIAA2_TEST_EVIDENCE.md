# MIAA 2.0 — TEST EVIDENCE

**Updated:** 2026-12-31

| Command | Exit | Result |
|---|---|---|
| `npm test -- --silent` | `0` | **24 passed, 24 total suites; 305 passed, 305 total tests** (44.158 s) |
| `npx tsc --noEmit` | `0` | **0 errors** |
| `npx eslint` (`mockExamEngine.ts`, `mock-exam.tsx`, `practice.tsx`, `contracts.ts`, `reviewService.ts`, `mock-exam-engine.test.ts`) | `0` | **0 errors, 0 warnings** |

## Honest Scope Notice
- All 24 suites execute in Jest/Node. Rendered native RN component tests and live Android device tests are **NOT VERIFIED** (`@testing-library/react-native` and `adb` unavailable).
