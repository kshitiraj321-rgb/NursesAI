# MIAA 2.0 — TEST EVIDENCE

**Updated:** 2026-12-31

| Command | Exit | Result |
|---|---|---|
| `npx tsc --noEmit` | `0` | **0 errors** |
| `npm test -- --silent` | `0` | **33 passed, 33 total suites; 386 passed, 386 total tests** (20.985 s) |
| `npx eslint __tests__/backend-concurrency-and-migration.test.ts __tests__/pattern-engine.test.ts` | `0` | **0 errors, 0 warnings** |
| `npx eslint app/dailytopics.tsx app/quiz.tsx __tests__/legacy-ask-migration.test.ts` | `0` | **0 errors, 0 warnings** |
| `node -e "JSON.parse(...)"` (`app.json`, `eas.json`) | `0` | **VALID JSON** |

## Honest Scope Notice
- All 33 suites execute in Jest/Node. Rendered native RN component tests (`B-007`), live Firestore/Auth emulator & staging tests (`B-008`), and physical Android device tests (`B-009`) are **NOT VERIFIED**.
