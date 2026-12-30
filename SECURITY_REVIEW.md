# NursesAI Security Review (Phase 3)

This document summarizes the security posture, trust boundaries, safeguards, and deployment approval gates introduced in Phase 3. No secrets, API keys, tokens, or `.env` values are recorded here.

## 1. Trust Boundaries

| Boundary | Components | Controls |
| --- | --- | --- |
| **Client → Backend API** | Expo app (`utils/config.ts` → `API_BASE_URL`) → Express (`backend/server.js`) | Firebase ID token sent as `Authorization: Bearer <token>` and verified server-side via `firebase-admin` (`verifyToken`). Backend URL is non-secret configuration (`EXPO_PUBLIC_API_URL` with Render fallback). |
| **Client → Firestore** | Mobile/Web app (`firebase.ts`, `data/practice/repository.ts`) → Cloud Firestore | Enforced by `firestore.rules`: authenticated users can only access their own `/users/{userId}/**` subtree; all other paths are denied by default. |
| **Auth Lifecycle → Local Cache** | `context/AuthContext.tsx` → `practiceRepository` | Single `onAuthStateChanged` owner. Clears local cache immediately on sign-out. Auth-generation guard prevents stale Firestore hydration responses from overwriting a newer session's state. App boot does not block indefinitely on offline Firestore hydration. |
| **Backend → OpenAI / Firebase Admin** | Express handlers → external APIs | Server-side credentials loaded from environment variables only. Request timeouts prevent hung connections. `sanitizeErrorMessage` ensures raw `err.message`, stack traces, and secrets are never returned in HTTP 500 responses. `createSafeLogger` redacts sensitive keys and token patterns before emitting JSON logs. |

## 2. Rate Limiting (Temporary Safeguard & Upgrade Path)

`backend/middleware/security.js` provides `createRateLimiter({ windowMs, maxRequests, keyFn })`.

- **Current behavior:** Fixed-window, single-instance in-memory counter keyed by authenticated UID (or client IP fallback), with expired-entry pruning to bound memory usage. Returns HTTP `429` JSON with `Retry-After`.
- **Limitation:** This is a **temporary single-instance in-memory safeguard**, NOT production-grade distributed protection. Counters reset on process restart and are not shared across replicas or regions.
- **Upgrade path before scaling beyond one instance:**
  1. Replace in-memory map with a shared distributed store (e.g., Redis sliding-window/token-bucket limiter), **or**
  2. Enforce rate limiting at an edge API gateway / WAF / reverse proxy in front of the backend.

## 3. Firestore Rules Contract (`firestore.rules`)

`firestore.rules` is version-controlled in the repo and **has NOT been deployed**.

- **Authorized access:**
  - `request.auth != null && request.auth.uid == userId` may `read` and `write` documents under `/users/{userId}/{document=**}` (including `mastery`, `mistakes`, `attempts`, and user-scoped subcollections).
- **Unauthorized access (denied):**
  - Unauthenticated requests (`request.auth == null`) to any path.
  - Authenticated user `A` attempting to read or write `/users/{B}/**` where `A != B`.
  - Any read or write to top-level or unrecognized paths outside `/users/{userId}/**` (explicit default deny: `allow read, write: if false;`).

## 4. Client-Side Firebase Config Note

The Firebase client configuration in `firebase.ts` contains public project identifiers intended for client SDK initialization (not server secrets). Security of user data relies on:
- Server-side ID token verification (`firebase-admin`) for backend API routes, and
- Deployed `firestore.rules` enforcing per-user isolation for direct Firestore access.

Never place server credentials (such as Firebase Admin service account JSON or OpenAI API keys) in client files or `EXPO_PUBLIC_*` environment variables.

## 5. Deployment Approval Gates

Explicit human approval is required **before** any of the following actions:
1. **Deploying `firestore.rules`:** Review and test rules against the Firebase Emulator Suite (`@firebase/rules-unit-testing`) or staging project before running `firebase deploy --only firestore:rules`.
2. **Deploying backend changes:** Verify `EXPO_PUBLIC_API_URL`, CORS allowed origins, `OPENAI_API_KEY`, and `FIREBASE_SERVICE_ACCOUNT` in the hosting environment, and confirm `createRateLimiter` / `createRequestTimeout` / `sanitizeErrorMessage` / `createSafeLogger` are wired in `backend/server.js`.
3. **Migrating or backfilling production data:** Take a verified backup, run a dry-run on staging/emulated data, and confirm rollback steps before modifying production Firestore collections.
