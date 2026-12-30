# NURSEAI — PHASE 5.1B: FIRESTORE RULES HARDENING REPORT

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Verdict:** **`IMPLEMENTED LOCALLY — EMULATOR VALIDATION PENDING`** *(do **not** deploy to production until emulator tests pass)*

---

## 1. What Changed and Why

### `firestore.rules` (local only; **NOT deployed**)
Replaced the permissive wildcard rule `match /users/{userId}/{document=**}` with **explicit per-collection match blocks** and shared helpers (`isOwner(userId)` and `hasMatchingUserId(userId)`):

- **`attempts/{attemptId}`** (Gen 2): `read` by owner; `create` only when `userId == path userId`, `id is string`, `conceptId is string`, and `isCorrect is bool`; **`allow update, delete: if false;`** (append-only event log).
- **`mistakes/{conceptId}` & `mastery/{conceptId}`** (Gen 2): `read` by owner; `create` requires matching `userId` and `conceptId == docId`; `update` requires matching `userId` and **immutable `userId` and `conceptId`**; `allow delete: if false;`.
- **`quizResults/{resultId}`, `messages/{messageId}`, `feedback/{feedbackId}`** (Gen 1): `read, create` by owner; **`allow update, delete: if false;`** (append-only logs).
- **`meta/retention`, `topicProgress/{topicId}`, `mistakeBank/{mistakeId}`**: `read, create, update` by owner; `allow delete: if false;`.
- **Default deny:** `match /{document=**} { allow read, write: if false; }` now blocks **both** top-level unknown paths **and** unknown subcollections under `/users/{userId}/`.

### `__tests__/phase3-security-platform.test.ts`
- Updated the static `firestore.rules` contract test to assert all 9 explicit collection blocks, removal of the wildcard user rule, `isOwner`/`hasMatchingUserId`, append-only/no-delete invariants, immutable `userId`/`conceptId` on update, and default deny.
- Removed the obsolete `jest.mock("expo/virtual/env", ...)` line (no longer needed after Phase 3's dynamic lookup fix in `utils/config.ts`), resolving 5 `import/first` ESLint warnings.

---

## 2. What Was Intentionally Preserved
- **Zero breaking changes to Gen 1 payloads:** Did **not** require `userId` inside the document body of `meta/retention`, `quizResults`, `topicProgress`, `mistakeBank`, `messages`, or `feedback` (all 6 omit `userId` in the current app).
- **Zero changes to application source code** (`app/`, `components/`, `context/`, `data/`, `hooks/`, `utils/`, `backend/`).
- **Zero new dependencies installed**, **no deployments**, **no live data migrations**, and **no destructive Git commands**. All existing modified and untracked files were preserved.

---

## 3. Compatibility Checks Performed
- Verified every write path in `data/practice/repository.ts`, `app/practice-session.tsx`, `app/quiz.tsx`, `app/dailytopics.tsx`, and `app/(tabs)/askai.tsx` against the new per-collection rules:
  - `attempts`: always writes new ID with `userId`, `id`, `conceptId`, `isCorrect` (never updates/deletes).
  - `mistakes` / `mastery`: always writes `userId` and `conceptId == docId` (never deletes).
  - All 6 Gen 1/shared paths match their exact create/update lifecycle with zero client-side deletes.

---

## 4. Verification Evidence (Actual Commands & Exit Codes)

| Command | Exit Code | Result |
|---|---|---|
| `npx tsc --noEmit` | `0` | **0 errors** |
| `npm test` | `0` | **8/8 suites, 209/209 tests passed** |
| `npx eslint __tests__/phase3-security-platform.test.ts --max-warnings 0` (initial run) | `1` | 0 errors, **5 `import/first` warnings** (obsolete `jest.mock` line) |
| `npx eslint __tests__/phase3-security-platform.test.ts --max-warnings 0 && npx jest __tests__/phase3-security-platform.test.ts` (after cleanup) | `0` | **0 errors, 0 warnings; 1/1 suite, 9/9 tests passed** |

---

## 5. Remaining Risks & Unverified Behaviour
1. **Emulator certification is NOT claimed:** Live Firebase Rules Emulator tests (`@firebase/rules-unit-testing`) were **not executed** because Java JDK, `firebase-tools`, `@firebase/rules-unit-testing`, and `firebase.json` are absent locally.
2. **Future client-side account deletion:** Blocked by `allow delete: if false;`; must be implemented server-side via Firebase Admin SDK.
3. **Production deployment gate:** Do not run `firebase deploy --only firestore:rules` until the full allow/deny matrix passes in the local Firestore Emulator and human approval is granted.
4. **Gen 1 payload schema depth:** Gen 1/shared collections intentionally omit strict field-level validation for backward compatibility with existing records.
