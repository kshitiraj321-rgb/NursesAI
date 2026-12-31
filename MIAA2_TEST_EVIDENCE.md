# MIAA 2.0 — TEST EVIDENCE

**Updated:** 2026-12-31

| Command | Exit | Result |
|---|---|---|
| `npm test -- --silent` | `0` | **25 passed, 25 total suites; 316 passed, 316 total tests** (38.407 s) |
| `npx tsc --noEmit` | `0` | **0 errors** |
| `npx eslint` (`reviewService.ts`, `reviewStore.ts`, `mockExamEngine.ts`, `mock-exam.tsx`, `miaa2-security-and-mock-audit.test.ts`) | `0` | **0 errors, 0 warnings** |

## Honest Scope Notice
- All 25 suites execute in Jest/Node. Rendered native RN component tests and live Android device tests are **NOT VERIFIED** (`@testing-library/react-native` and `adb` unavailable).
