# NURSEAI — PHASE 5.1: FIRESTORE SECURITY VALIDATION

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Scope:** Stage 1 (Environment & Schema Assessment), Stage 2 (Allow/Deny Test Matrix), Stage 3 (Emulator Execution Status), Stage 4 (Evidence & Verdict).  
**Final Verdict:** **`PASS WITH CONDITIONS`**  
> **Important:** **0 of 18 Firestore Rules Emulator tests were executed.** All runtime emulator rows are marked **`UNVERIFIED`** (never `PASS`) because Java JDK, `firebase-tools`, `@firebase/rules-unit-testing`, and `firebase.json` are not installed in this environment. Production rules deployment remains **BLOCKED** until the emulator matrix is executed and passes.

---

## 1. Environment & Versions

| Component | Status | Observed Value |
|---|---|---|
| Node.js | Available | `v24.14.1` |
| npm | Available | `11.17.0` |
| `firebase` client SDK (`package.json`) | Installed | `^12.11.0` |
| `@firebase/rules-unit-testing` | **MISSING** | Not in `package.json` |
| Firebase CLI (`firebase` / `firebase-tools`) | **MISSING** | Not found on `PATH` |
| Java JDK (`java`, required for Firestore Emulator) | **MISSING** | Not on `PATH`; absent at `C:\Program Files\Java`, `C:\Program Files\Android\Android Studio\jbr\bin\java.exe`, `C:\Program Files\Eclipse Adoptium` |
| `firebase.json` (emulator config) | **MISSING** | `Test-Path e:\NursesAI\firebase.json` → `False` |
| Android `adb` / `emulator` | **MISSING** | Not found on `PATH` |

*No packages were downloaded or installed without explicit user approval.*

---

## 2. Rules Architecture & Actual Firestore Schema Reviewed

### Active Local Rules File: `firestore.rules` (lines 1–15, NOT deployed)
```javascript
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == userId;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

### Actual Firestore Collections Accessed by NurseAI (`git grep` verified)
All application reads and writes are strictly scoped under `/users/{uid}/...`:

| Path | Operations | Source Location(s) |
|---|---|---|
| `users/{uid}/attempts/{attemptId}` | `set` (transaction) | `data/practice/repository.ts:159` |
| `users/{uid}/mistakes/{conceptId}` | `get`, `set` (transaction), `getDocs` | `data/practice/repository.ts:160, 365` |
| `users/{uid}/mastery/{conceptId}` | `get`, `set` (transaction), `getDocs` | `data/practice/repository.ts:161, 361` |
| `users/{uid}/meta/retention` | `getDoc`, `setDoc`, `batch.set`, `onSnapshot` | `hooks/useRetention.ts:32`, `app/dailytopics.tsx:109`, `app/quiz.tsx:213` |
| `users/{uid}/quizResults/{autoId}` | `batch.set`, `getDocs(orderBy("createdAt","desc"), limit(50))` | `app/quiz.tsx:192`, `context/IntelligenceContext.tsx:70` |
| `users/{uid}/topicProgress/{safeTopicId}` | `setDoc` (merge), `batch.set` (merge) | `app/quiz.tsx:107, 205` |
| `users/{uid}/mistakeBank/{mId}` | `getDoc`, `batch.set` (merge), `getDocs(where("mastered","==",false), limit(15))` | `app/quiz.tsx:118, 229, 261` |
| `users/{uid}/messages/{autoId}` | `addDoc`, `getDocs(orderBy("createdAt","asc"))` | `app/(tabs)/askai.tsx:162, 191, 223, 258` |
| `users/{uid}/feedback/{autoId}` | `addDoc` | `app/(tabs)/askai.tsx:117` |

*(No top-level collections outside `/users/{uid}` are read or written by the client app.)*

---

## 3. Allow / Deny Test Matrix (18 Scenarios)

| # | Scenario | Actor | Path / Query | Expected | Emulator Result |
|---|---|---|---|---|---|
| 1 | Read own mastery doc | `userA` | `GET /users/userA/mastery/c1` | ALLOW | `UNVERIFIED` |
| 2 | Write own attempt doc (`userId: "userA"`) | `userA` | `SET /users/userA/attempts/a1` | ALLOW | `UNVERIFIED` |
| 3 | Read own mistakes & mastery collections | `userA` | `LIST /users/userA/mastery`, `LIST /users/userA/mistakes` | ALLOW | `UNVERIFIED` |
| 4 | Write & listen to own retention doc | `userA` | `GET/SET /users/userA/meta/retention` | ALLOW | `UNVERIFIED` |
| 5 | Query own `quizResults` (`orderBy createdAt desc, limit 50`) | `userA` | `QUERY /users/userA/quizResults` | ALLOW | `UNVERIFIED` |
| 6 | Query own `mistakeBank` (`where mastered == false, limit 15`) | `userA` | `QUERY /users/userA/mistakeBank` | ALLOW | `UNVERIFIED` |
| 7 | Write/read own `messages` & write `feedback` | `userA` | `ADD/QUERY /users/userA/messages`, `ADD /users/userA/feedback` | ALLOW | `UNVERIFIED` |
| 8 | Write own `topicProgress` | `userA` | `SET /users/userA/topicProgress/t1` | ALLOW | `UNVERIFIED` |
| 9 | Unauthenticated read | `null` | `GET /users/userA/mastery/c1` | DENY | `UNVERIFIED` |
| 10 | Unauthenticated write | `null` | `SET /users/userA/meta/retention` | DENY | `UNVERIFIED` |
| 11 | Cross-user read | `userA` | `GET /users/userB/mistakes/c1` | DENY | `UNVERIFIED` |
| 12 | Cross-user write | `userA` | `SET /users/userB/attempts/a1` | DENY | `UNVERIFIED` |
| 13 | Cross-user collection query | `userA` | `QUERY /users/userB/quizResults` | DENY | `UNVERIFIED` |
| 14 | Cross-user delete | `userA` | `DELETE /users/userB/messages/m1` | DENY | `UNVERIFIED` |
| 15 | Top-level / unrecognized collection read | `userA` | `GET /admin/config` | DENY | `UNVERIFIED` |
| 16 | Top-level / unrecognized collection write | `userA` | `SET /publicData/x` | DENY | `UNVERIFIED` |
| 17 | Write own attempt with **forged/mismatched `userId`** field | `userA` | `SET /users/userA/attempts/a2` (`{ userId: "userB" }`) | **Currently ALLOW (gap — see §6)** | `UNVERIFIED` |
| 18 | Write own mastery with **missing `userId` / malformed fields** | `userA` | `SET /users/userA/mastery/c2` (`{}`) | **Currently ALLOW (gap — see §6)** | `UNVERIFIED` |

---

## 4. Actual Test Execution Results

- **Static contract tests (already passing in Jest):** `__tests__/phase3-security-platform.test.ts` (9/9 passed — checks file text presence of `rules_version = '2'`, `request.auth != null && request.auth.uid == userId`, and default deny).
- **Live Firestore Rules Emulator tests:** **NOT EXECUTED** (`0/18` run; all marked `UNVERIFIED`).
- **Blocker:** Local environment lacks Java JDK, `firebase-tools`, `@firebase/rules-unit-testing`, and `firebase.json`.

---

## 5. Failed Tests & Root Causes

No emulator tests failed because none could be launched. The environment prerequisite gap is documented in §1 and exact setup commands are provided below:

```powershell
# 1. Install Java JDK 17+ (e.g. Eclipse Adoptium Temurin 17)
#    https://adoptium.net/

# 2. Install Firebase CLI and rules test SDK (approval required before running)
npm install -g firebase-tools
npm install --save-dev @firebase/rules-unit-testing

# 3. Create minimal local-only firebase.json referencing firestore.rules
#    { "firestore": { "rules": "firestore.rules" }, "emulators": { "firestore": { "port": 8080 } } }

# 4. Run isolated local emulator suite (never touches production)
firebase emulators:exec --only firestore "npx jest __tests__/firestore.rules.emulator.test.ts"
```

---

## 6. Security Gaps Identified (Static Review)

1. **Medium — No document-body ownership validation:** `firestore.rules` verifies the path (`request.auth.uid == userId`), but does **not** enforce `request.resource.data.userId == userId` on `attempts`, `mistakes`, and `mastery` writes. *(Mitigated partially on read by `data/practice/repository.ts`, which filters `data.userId === userId`.)*
2. **Medium — No schema/type validation or field allowlists:** Authenticated users can write arbitrary shapes, oversized payloads, or unexpected subcollection names under `/users/{uid}/**`.
3. **Low/Info — No explicit immutability rule for `attempts`:** `users/{uid}/attempts/{attemptId}` is intended as an immutable event log, but current `allow read, write` permits updates/deletes by the owning user.

*(Recommended hardening is documented here only; no changes were made to `firestore.rules` or application code pending approval.)*

---

## 7. Final Verdict: **`PASS WITH CONDITIONS`**

- **Path-level auth & isolation design:** Sound (strict UID scoping + explicit default deny; matches 100% of actual app collection paths).
- **Mandatory condition before production rules deployment:** Install Java JDK 17 + `firebase-tools` + `@firebase/rules-unit-testing`, add local `firebase.json`, execute all **18 emulator test scenarios**, and confirm whether to add document-body `userId` / immutability hardening to `firestore.rules`.
- **No production rules deployed, no live user data accessed, no source files modified.**
