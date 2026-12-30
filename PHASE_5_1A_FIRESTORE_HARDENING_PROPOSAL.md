# NURSEAI — PHASE 5.1A: FIRESTORE RULES HARDENING PROPOSAL

**Project:** `E:\NursesAI`  
**Date:** 2026-12-30  
**Scope:** Read-only security impact analysis of all 9 Firestore collections and proposed per-collection hardening for `firestore.rules`. No code, rules, or packages were modified.  
**Recommendation:** **`READY FOR HARDENING`** *(local `firestore.rules` update + emulator verification; **NO production deployment** without emulator pass and explicit approval)*

---

## 1. Existing Rule Behaviour (`firestore.rules:1-15`)

Currently, `firestore.rules` applies a single wildcard rule for all user paths:
```javascript
match /users/{userId}/{document=**} {
  allow read, write: if request.auth != null && request.auth.uid == userId;
}
match /{document=**} {
  allow read, write: if false;
}
```
- **What it protects:** Unauthenticated access, cross-user path reads/writes, and top-level unrecognized collections.
- **What it does NOT protect:**
  1. Document-body `userId` spoofing/omission on Gen 2 collections (`attempts`, `mistakes`, `mastery`).
  2. Overwrites or deletions of append-only records (`attempts`, `quizResults`, `messages`, `feedback`).
  3. Arbitrary subcollection creation or arbitrary field writes under `/users/{uid}/**`.

---

## 2. Actual Write-Path Evidence (All 9 Collections)

`git grep` confirmed **zero** client-side Firestore delete calls (`deleteDoc`, `.delete()`, `updateDoc`) anywhere in `app/`, `components/`, `context/`, `data/`, `hooks/`, or `utils/`.

| # | Collection Path | Write Operations | `userId` Field in Payload? | Required / Core Payload Fields | Source Evidence |
|---|---|---|---|---|---|
| 1 | `users/{uid}/attempts/{attemptId}` | `transaction.set` (always new ID from `generateAttemptId()`) | **YES (always)** | `id`, `userId`, `questionId`, `conceptId`, `topicId`, `mode`, `selectedOptionIndex`, `correctOptionIndex`, `isCorrect`, `timeSpentSeconds`, `attemptedAt` | `data/practice/repository.ts:159`, `app/practice-session.tsx:114` |
| 2 | `users/{uid}/mistakes/{conceptId}` | `transaction.set` (creates & updates same doc per concept) | **YES (always)** | `id`, `userId`, `conceptId`, `topicId`, `questionId`, `failureCount`, `consecutiveCorrect`, `status`, timestamps | `data/practice/repository.ts:160` |
| 3 | `users/{uid}/mastery/{conceptId}` | `transaction.set` (creates & updates same doc per concept) | **YES (always)** | `userId`, `conceptId`, `topicId`, `subjectId`, `state`, `totalAttempts`, `correctAttempts`, `consecutiveCorrect`, `easeFactor`, `intervalDays` | `data/practice/repository.ts:161` |
| 4 | `users/{uid}/meta/retention` | `getDoc` + full `setDoc` / `batch.set` (no merge) | **NO (absent)** | `dailyGoal`, `todayProgress`, `lastActiveDate`, `streak`, `completedToday` | `app/quiz.tsx:213-222`, `app/dailytopics.tsx:109-125` |
| 5 | `users/{uid}/quizResults/{autoId}` | `batch.set` (always auto-ID) | **NO (absent)** | `topic`, `score`, `total`, `correctAnswers`, `totalQuestions`, `weakTopics`, `strongTopics`, `createdAt`, `lastAttemptAt` | `app/quiz.tsx:192-203` |
| 6 | `users/{uid}/topicProgress/{safeTopicId}` | `setDoc` (merge) & `batch.set` (merge) | **NO (absent)** | `status`, `updatedAt`; optional `lastScore`, `attempts` (`increment(1)`) | `app/quiz.tsx:107, 205-211` |
| 7 | `users/{uid}/mistakeBank/{mId}` | `getDoc` + `batch.set` (merge) | **NO (absent)** | Question fields, `sourceType`, `subject`, `topic`, `mastered`, `mistakeCount`, `lastFailedAt`, `createdAt` (create only), `lastCorrectedAt` | `app/quiz.tsx:229-266` |
| 8 | `users/{uid}/messages/{autoId}` | `addDoc` (always auto-ID) | **NO (absent)** | `id`, `role`, `content`, `mode`, optional V2 envelope fields, `createdAt` | `app/(tabs)/askai.tsx:162, 191, 223` |
| 9 | `users/{uid}/feedback/{autoId}` | `addDoc` (always auto-ID) | **NO (absent)** | `messageId`, `type`, `createdAt` | `app/(tabs)/askai.tsx:117-121` |

### Compatibility Impact Alert
**Enforcing `request.resource.data.userId == userId` in the wildcard rule WOULD BREAK 6 of 9 collections** (`meta/retention`, `quizResults`, `topicProgress`, `mistakeBank`, `messages`, `feedback`). Hardening **must** be done per collection.

---

## 3. Lifecycle & Mutation Requirements

| Collection | Create | Update | Delete (Client) | Rationale |
|---|---|---|---|---|
| `attempts` | ALLOW (`userId == uid`) | **DENY** | **DENY** | Append-only event log; client never mutates or deletes past attempts |
| `mistakes` | ALLOW (`userId == uid`) | ALLOW (`userId` immutable, `== uid`) | **DENY** | Evolves `ACTIVE → IMPROVING → RESOLVED` (2 consecutive correct) |
| `mastery` | ALLOW (`userId == uid`) | ALLOW (`userId` immutable, `== uid`) | **DENY** | Evolves through mastery state machine |
| `meta/retention` | ALLOW | ALLOW | **DENY** | Updated in place on every completed activity / day rollover |
| `quizResults` | ALLOW | **DENY** | **DENY** | Always created with new auto-ID; historical quiz log |
| `topicProgress` | ALLOW | ALLOW | **DENY** | Merged on quiz start (`attempted`) and completion (`completed`) |
| `mistakeBank` | ALLOW | ALLOW | **DENY** | Merged on repeat failure and on `mastered: true` clearance |
| `messages` | ALLOW | **DENY** | **DENY** | Always created with `addDoc`; chat history log |
| `feedback` | ALLOW | **DENY** | **DENY** | Always created with `addDoc`; immutable feedback event |

*Administrative / account-deletion note:* Future GDPR/account-deletion or migration cleanup workflows should execute server-side via **Firebase Admin SDK** (or an explicit approved backend endpoint), not unrestricted client deletes.

---

## 4. Firebase Admin Bypass Implication

- `git grep` confirms `backend/` currently makes **zero** Firestore calls (`firebase-admin` is used solely for `admin.auth().verifyIdToken(token)` in `backend/server.js:49`).
- **Implication:** Any future backend service or migration script using `firebase-admin` **completely bypasses `firestore.rules`**. Server-side code must therefore enforce its own UID ownership checks, input validation, and audit logging.

---

## 5. Proposed Hardened `firestore.rules` (NOT Applied Yet)

```javascript
rules_version = '2';

service cloud.firestore {
  match /databases/{database}/documents {
    function isOwner(userId) {
      return request.auth != null && request.auth.uid == userId;
    }

    function hasMatchingUserId(userId) {
      return request.resource.data.userId == userId;
    }

    match /users/{userId} {
      // Gen 2: append-only attempts (userId required, immutable)
      match /attempts/{attemptId} {
        allow read: if isOwner(userId);
        allow create: if isOwner(userId)
          && hasMatchingUserId(userId)
          && request.resource.data.id is string
          && request.resource.data.conceptId is string
          && request.resource.data.isCorrect is bool;
        allow update, delete: if false;
      }

      // Gen 2: mutable mistakes (userId required and immutable on update)
      match /mistakes/{conceptId} {
        allow read: if isOwner(userId);
        allow create: if isOwner(userId)
          && hasMatchingUserId(userId)
          && request.resource.data.conceptId == conceptId;
        allow update: if isOwner(userId)
          && hasMatchingUserId(userId)
          && request.resource.data.userId == resource.data.userId
          && request.resource.data.conceptId == resource.data.conceptId;
        allow delete: if false;
      }

      // Gen 2: mutable mastery (userId required and immutable on update)
      match /mastery/{conceptId} {
        allow read: if isOwner(userId);
        allow create: if isOwner(userId)
          && hasMatchingUserId(userId)
          && request.resource.data.conceptId == conceptId;
        allow update: if isOwner(userId)
          && hasMatchingUserId(userId)
          && request.resource.data.userId == resource.data.userId
          && request.resource.data.conceptId == resource.data.conceptId;
        allow delete: if false;
      }

      // Shared retention doc (no userId field in current payload)
      match /meta/retention {
        allow read, create, update: if isOwner(userId);
        allow delete: if false;
      }

      // Gen 1 append-only logs (no userId field in current payload)
      match /quizResults/{resultId} {
        allow read, create: if isOwner(userId);
        allow update, delete: if false;
      }

      match /messages/{messageId} {
        allow read, create: if isOwner(userId);
        allow update, delete: if false;
      }

      match /feedback/{feedbackId} {
        allow read, create: if isOwner(userId);
        allow update, delete: if false;
      }

      // Gen 1 mutable docs (no userId field in current payload)
      match /topicProgress/{topicId} {
        allow read, create, update: if isOwner(userId);
        allow delete: if false;
      }

      match /mistakeBank/{mistakeId} {
        allow read, create, update: if isOwner(userId);
        allow delete: if false;
      }
    }

    // Explicit default deny for all other paths & unknown subcollections
    match /{document=**} {
      allow read, write: if false;
    }
  }
}
```

---

## 6. Potential Compatibility Issues & Mitigations

1. **Future client-side account deletion:** Blocked by `allow delete: if false`. **Mitigation:** Implement account deletion via authenticated Cloud Function / backend endpoint using `firebase-admin`.
2. **Legacy `topicProgress` / `mistakeBank` with unknown subcollections:** Unknown subcollections under `/users/{uid}` are now denied (good for security). Confirmed zero other subcollections exist in the repo.
3. **Old client builds:** If any older app version writes `attempts` without `id`/`conceptId`/`isCorrect` or updates `messages`/`quizResults`, those writes would fail after deployment. Verified current repo always sends those fields.
4. **Emulator prerequisite:** Proposed rules must pass all emulator tests (below) before any staging or production deployment.

---

## 7. Proposed Emulator Test Cases (in addition to Phase 5.1 matrix)

1. `attempts`: ALLOW owner `create` with matching `userId`; DENY forged `userId`, missing `userId`, `update`, and `delete`.
2. `mistakes` & `mastery`: ALLOW owner `create` & `update` with matching `userId` and `conceptId`; DENY changing `userId` or `conceptId` on update; DENY `delete`.
3. `quizResults`, `messages`, `feedback`: ALLOW owner `create`/`read` without `userId`; DENY `update` and `delete`.
4. `meta/retention`, `topicProgress`, `mistakeBank`: ALLOW owner `create`/`update` without `userId`; DENY `delete`.
5. Unknown subcollection under `/users/{uid}/random/doc`: DENY read and write.
6. Unauthenticated & cross-user access on all 9 collections: DENY.

---

## 8. Rollback Considerations

- Replacing `firestore.rules` locally is fully reversible via version control.
- In production (once approved & deployed), keep the previous rules version saved in Firebase Console Rules History (or Git tag) for instant 1-click rollback if any unexpected permission-denied errors appear.

---

## Recommendation: **`READY FOR HARDENING`**

All 9 write paths, payload structures, and mutation lifecycles are verified. Proceed with updating local `firestore.rules` **only after** approval, then execute the full emulator matrix once Java JDK 17+, `firebase-tools`, and `@firebase/rules-unit-testing` are installed.
