# NURSEAI — PHASE 5.1C: FIRESTORE EMULATOR CERTIFICATION

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Final Verdict:** **`PASS`**  
*(Isolated local emulator certification complete for current `firestore.rules`. Production rules deployment remains **approval-gated** and was **not** executed.)*

---

## 1. Environment & Tooling Versions

| Component | Version / Location | Notes |
|---|---|---|
| Node.js / npm | `v24.14.1` / `11.17.0` | Pre-installed |
| Java Runtime | OpenJDK **Temurin `25.0.5.1+2 LTS`** (`C:\Users\kshit\.jdk25\jdk-25.0.5.1+2`) | Portable ZIP (no UAC/admin needed). `firebase-tools 16.0.1` rejected JDK 17 (`requires Java 25+`). |
| Firebase CLI | `firebase-tools` **`16.0.1`** (global) | Keeps project `package.json` free of CLI bloat |
| Firestore Emulator | `cloud-firestore-emulator-v1.23.0.jar` | Bound strictly to `127.0.0.1:8080`, project `demo-nurseai-rules-test` (`singleProjectMode: true`) |
| Rules Test SDK | `@firebase/rules-unit-testing@5` (devDependency) | Compatible with existing `firebase@^12.11.0` (`12.19.0`); v6 required `firebase@^13.0.0` |
| Existing `firebase` SDK | `12.19.0` (unchanged) | Preserved without `--force` or `--legacy-peer-deps` |

*(Note: portable JDK 17 was downloaded first to `C:\Users\kshit\.jdk17` before discovering `firebase-tools 16.0.1` requires Java 25+; it is safe to delete if you want to reclaim disk space.)*

---

## 2. Files Added / Modified for Local Testing
- `firebase.json` (NEW) — isolated local Firestore emulator config (`rules: "firestore.rules"`, host `127.0.0.1`, port `8080`, `singleProjectMode: true`).
- `jest.emulator.config.js` (NEW) — dedicated Jest config matching `<rootDir>/emulator-tests/**/*.test.ts`.
- `emulator-tests/firestore.rules.emulator.test.ts` (NEW) — real emulator test suite against `firestore.rules` (zero mocks/static assertions).
- `package.json` (MODIFIED) — added `@firebase/rules-unit-testing@5` to `devDependencies`; updated `"test"` to `jest --testPathIgnorePatterns=emulator-tests` and added `"test:rules"`.

---

## 3. Emulator Execution Output (Actual Run — Exit Code `0`)

Command:
```powershell
$env:JAVA_HOME="C:\Users\kshit\.jdk25\jdk-25.0.5.1+2"
$env:PATH="$env:JAVA_HOME\bin;$env:PATH"
firebase emulators:exec --project demo-nurseai-rules-test --only firestore "npx jest --config jest.emulator.config.js --runInBand"
```

Results (**1/1 suite passed, 12/12 tests passed, 22 s, exit code `0`**):
- `1. Unauthenticated access (default deny)`
  - `√ denies unauthenticated read and write across user paths and root` (3152 ms)
- `2. Gen 2: users/{uid}/attempts/{attemptId} (create-only, strict payload)`
  - `√ allows owner to create valid attempt and read it` (585 ms)
  - `√ denies mismatched userId, missing required fields, and wrong types` (513 ms)
  - `√ denies update and delete by owner (immutable event log)` (281 ms)
  - `√ denies cross-user read and create` (168 ms)
- `3. Gen 2: users/{uid}/mistakes/{conceptId} & mastery/{conceptId}`
  - `√ allows owner create, valid update, and collection list` (779 ms)
  - `√ denies mismatched userId/conceptId on create and mutation on update` (766 ms)
  - `√ denies owner delete and cross-user access` (310 ms)
- `4. Shared mutable doc: users/{uid}/meta/retention`
  - `√ allows owner create/read/full replace without userId; denies delete and cross-user` (443 ms)
- `5. Gen 1 append-only logs: quizResults, messages, feedback`
  - `√ allows owner create and app query patterns; denies update, delete, and cross-user` (685 ms)
- `6. Gen 1 mutable docs: topicProgress, mistakeBank`
  - `√ allows owner create, merge update, and mistakeBank query; denies delete and cross-user` (471 ms)
- `7. Unknown subcollections and top-level paths (default deny)`
  - `√ denies owner read/write to unknown subcollections and top-level paths` (177 ms)

*(Permission-denied `GrpcConnection RPC 'Write' ... PERMISSION_DENIED` warnings in the emulator log are the expected denied assertions enforced by `firestore.rules`.)*

---

## 4. Issues Encountered & Resolved
1. **Peer dependency mismatch:** `@firebase/rules-unit-testing@6.0.0` required `firebase@^13.0.0` while NurseAI uses `firebase@^12.11.0`. Resolved cleanly by installing `@firebase/rules-unit-testing@5`.
2. **JDK installation & version requirement:** System-wide Temurin JDK 17 MSI exited `1602` (UAC cancelled). Installed portable Temurin JDK 17 ZIP, discovered `firebase-tools 16.0.1` requires **Java 25+**, then installed portable **Temurin JDK 25.0.5.1+2 LTS** into `C:\Users\kshit\.jdk25`.
3. **Plain `npm test` picked up `emulator-tests/`:** First regression run hit `ECONNREFUSED 127.0.0.1:8080` on the emulator suite while all 8 unit suites passed. Resolved by adding `--testPathIgnorePatterns=emulator-tests` to `"test"` and a dedicated `"test:rules"` script in `package.json`.

---

## 5. Full Regression Verification (Actual Exit Codes)

| Check | Exit Code | Result |
|---|---|---|
| Firestore Rules Emulator (`demo-nurseai-rules-test`) | `0` | **1/1 suite, 12/12 tests passed** |
| `npx tsc --noEmit` | `0` | **0 errors** |
| `npx eslint app components context data hooks utils backend emulator-tests --max-warnings 0` | `0` | **0 errors, 0 warnings** |
| `npm test` | `0` | **8/8 suites, 209/209 tests passed** |

---

## 6. Restrictions Honored & Final Verdict

- **No production deployment**, **no live data migration**, **no production Firestore access**, **no destructive Git operations**, and **no unrelated app refactoring**.
- **Final Verdict: `PASS`** — All 9 explicitly defined collection paths and default-deny rules are **actually verified against the live local Firestore Rules Emulator**, and zero rules compatibility defects were found.
