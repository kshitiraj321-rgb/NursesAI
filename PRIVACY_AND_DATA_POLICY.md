# NURSEAI — PRIVACY, DATA RETENTION & INCIDENT RESPONSE POLICY

**Project:** `E:\NursesAI` | **Date:** 2026-12-30  
**Status:** Operational baseline draft (legal/regulatory compliance review required before external launch; no compliance certification claimed).

## 1. Personal Data Inventory
| Data Item | Storage Location | Purpose | User-Controlled? |
|---|---|---|---|
| Email, Display Name, UID | Firebase Auth + AsyncStorage session | Authentication & greeting | Yes (via Firebase Auth) |
| Learning Attempts / Mastery / Mistakes | Firestore `users/{uid}/{attempts,mistakes,mastery}` | Canonical Gen 2 progress & adaptive review | Read-only client deletes denied (integrity) |
| Retention & Streak | Firestore `users/{uid}/meta/retention` | Daily goal & streak tracking | Updated automatically |
| Legacy Quiz History & Mistake Bank | Firestore `users/{uid}/{quizResults,topicProgress,mistakeBank}` | Historical Gen 1 preservation | Preserved untouched |
| AskAI Chat & Feedback | Firestore `users/{uid}/{messages,feedback}` | Chat history & quality feedback | Sent to OpenAI API via backend (no UID in prompt) |

*No secrets, auth headers, tokens, or API keys are logged (`createSafeLogger` redacts sensitive fields).*

## 2. Retention & Deletion Design
- Client-side deletes are intentionally disabled in `firestore.rules` to prevent accidental loss of learning logs.
- **Account Deletion Workflow (to implement before public launch):** Authenticated backend endpoint using **Firebase Admin SDK** verifying ID token → deletes `users/{uid}/**` subcollections → deletes Firebase Auth user → emits redacted audit event.

## 3. Incident Response Procedure
1. **Detect & Triage:** Classify P0 (data exposure, clinical safety harm, auth bypass) vs P1/P2.
2. **Contain:** Revoke compromised credentials/tokens, roll back `firestore.rules` via Firebase Console Rules History, or switch `APPROVED_PRODUCTION_CORPUS = []`.
3. **Investigate:** Inspect redacted backend JSON logs & Firestore audit state (never copy raw secrets or user PII into tickets).
4. **Remediate & Notify:** Patch root cause, add regression test, notify affected users/owner as required.
