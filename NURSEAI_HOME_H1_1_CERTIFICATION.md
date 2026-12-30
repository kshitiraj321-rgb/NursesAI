# NURSEAI — TASK H1.1: DATA INTEGRITY & FUNCTIONAL CERTIFICATION REPORT

**Document ID:** `NURSEAI-AUDIT-H1.1-20261104`  
**Date:** November 4, 2026  
**Auditor:** Senior Software Architect, QA Engineer & Data Integrity Auditor  
**Target:** NurseAI Home Command Center (`HomeScreen.tsx` & `stitchTheme.ts`)  
**Scope:** Data Source Traceability, Demo Isolation, Feature Integration, Clinical Content Provenance, Test Suite Execution  
**Governing Standard:** Zero Silent Production Fabrication / Clinical Safety First  

---

## 1. Executive Summary

A comprehensive forensic audit of the newly implemented **NurseAI Home Command Center** (`HomeScreen.tsx`) was conducted to evaluate its data integrity, demo data isolation, feature routing, and clinical safety compliance.

While the implementation achieves **100% visual fidelity** to the Google Stitch design system specification and compiles cleanly under TypeScript (`npx tsc --noEmit` exit 0) and ESLint (exit 0), the architectural audit reveals **critical data isolation failures, hardcoded clinical prototypes, and broken parameter routing**:

1. **Severe Demo Data Leakage:** The screen presents static sample values (`Priya`, `18-Day Streak`, `Hypovolemic Shock: 68%`, `142 Questions Attempted`, `78% Accuracy`, `12 Mastered Concepts`, and `842 Aspirants`) directly in the UI. If a real user logs in with an email account lacking a `displayName`, or is offline, they are presented with fabricated statistics and a false name.
2. **Broken Route Contract on Action Cards:**
   - **"Test Yourself (4 Qs)"** routes to `/quiz` with `{ type: "concept", concept: "potassium-chloride-safety" }`. `app/quiz.tsx` does not accept `concept` parameters or `type === "concept"`, causing an empty topic payload to be dispatched to an external LLM endpoint (`/ask`), which will fail or generate nonsensical output.
   - **"PYQ Practice"** routes to `/quiz` with `{ type: "pyq" }` without specifying a topic or subject. `getQuestionsForTopic` returns an empty array, which triggers a secondary fallback to an unseeded LLM call.
   - **"1-Min Drill"** routes to `/practice-session` without specifying `mode: "CONCEPT_CHECK"`, defaulting to standard scenario MCQ rather than rapid triage retrieval.
3. **Unanchored Clinical Content:** The "IV Potassium Chloride Safety Rules" card is hardcoded in component JSX and does not originate from the verified `knowledgeRepository` or `questions.json` database. While the clinical facts reflect standard nursing pedagogy, they lack qualified institutional audit metadata.
4. **Unit Test Script Absence:** The previous `npm test` failure (exit code 1) was caused by a missing `"test"` script entry in `package.json`. Direct execution of Jest (`npx jest`) executed 5 suites and **157 tests, all passing (100%)**, but confirmed **zero unit or integration test coverage** for the Home screen.

**Final Certification Status:** **NOT APPROVED** for production release until the six required corrections are implemented and verified.

---

## 2. Data Source Traceability Matrix

Every value displayed on the Home Command Center screen was traced to its underlying runtime source:

| Displayed Value | Component & Line | Hook / Service / Provider | Underlying Firestore Entity | Calculated vs Stored | Hardcoded? | Offline Behaviour | Empty-State Behaviour | Classification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **User Name ("Priya")** | `greetingTitle` (`L163`) | `onAuthStateChanged(auth)` via `L32-43` | Firebase Auth `user.displayName` | Calculated (`split(" ")[0]`) | **YES (fallback)** | Shows `"Priya"` if auth not hydrated | Silently falls back to `"Priya"` | **MOCK / UNVERIFIED** |
| **Exam Target ("NORCET 2026")** | `targetLabel` (`L168`), `targetPill` (`L128`) | None | None | None | **YES** | Static string | Always `"NORCET 2026 TARGET"` | **HARDCODED** |
| **Study Streak ("Day 18 Streak")** | `streakText` (`L171`) | None | None (Bypasses `DailyTopics/StreakPopup`) | None | **YES** | Static string | Always `"Day 18 Streak"` | **HARDCODED** |
| **Learning Topic ("Hypovolemic Shock")** | `heroHeadline` (`L204`) | None (Bypasses `useIntelligenceContext`) | None (Bypasses `quizResults`) | None | **YES** | Static string | Always `"Hypovolemic Shock"` | **HARDCODED** |
| **Topic Progress ("68% / Topic 3 of 8")** | `progressValue` (`L211`), `topicStepText` (`L198`) | None | None | None | **YES** | Static string | Always `68%` | **HARDCODED** |
| **Mistake Count ("3 Mistakes")** | `mistakeTitle` (`L238`) | Direct Firestore query (`L47-68`) | `users/{uid}/mistakeBank` (mastered == false) | Stored / Aggregated (`getCountFromServer`) | **YES (Initial & Catch)** | Falls back to `3` | Displays `3` on initial render / catch | **REAL (online) / MOCK (offline/init)** |
| **Review Schedule ("24h decay")** | `mistakeDecayText` (`L253`) | None | None | None | **YES** | Static string | Always `"24h"` | **HARDCODED** |
| **Questions Attempted ("142 / +38")** | `metricNumber` (`L410`) | None (Bypasses `intelligenceData.totalAttempts`) | None | None | **YES** | Static string | Always `142` | **HARDCODED** |
| **Global Accuracy ("78%")** | `accuracyNumberRow` (`L417`) | None (Bypasses `intelligenceData.globalAccuracy`) | None | None | **YES** | Static string | Always `78%` | **HARDCODED** |
| **Mastered Concepts ("12 / 4 In Progress")** | `metricItem` (`L425`) | None (Bypasses `practiceRepository.getGlobalMasteryMetrics`) | None | None | **YES** | Static string | Always `12` | **HARDCODED** |
| **Subject Breakdown (Pharma 82%, CHN 64%)** | `breakdownItem` (`L440, L454`) | None | None | None | **YES** | Static string | Always `82%` and `64%` | **HARDCODED** |
| **Community Aspirants ("842 live")** | `communityTitle` (`L473`) | None | None | None | **YES** | Static string | Always `842` | **HARDCODED** |

---

## 3. Demo Data Isolation Findings

The audit evaluated whether sample data can leak into production environments:

### Finding D1: Persona Leakage via `"Priya"` Default
- **Root Cause:** `HomeScreen.tsx` line 71:
  ```typescript
  const displayName = currentUser?.displayName
    ? currentUser.displayName.split(" ")[0]
    : "Priya";
  ```
- **Impact:** Real nursing candidates registered with email/password (where `displayName` defaults to `null` in Firebase) will be addressed as "Namaste, Priya".
- **Severity:** **HIGH**
- **Required Change:** Replace `"Priya"` with `"Nurse"` or user email prefix, consistent with the rest of the application (`HomeHeader.tsx`).

### Finding D2: False Mistake Alert Generation
- **Root Cause:** State initialization and error handling default to `3`:
  ```typescript
  const [mistakeCount, setMistakeCount] = useState<number>(3);
  ...
  catch { setMistakeCount(3); }
  ```
- **Impact:** Any user opening the application with 0 mistakes, or users experiencing transient connection dropouts, are told: *"3 Mistakes Due for Review: Questions missed in NORCET AIIMS Mock #4"*.
- **Severity:** **HIGH (Clinical Data Integrity)**
- **Required Change:** Initialize state to `0` or `null`. Implement a conditional render that hides the alert or displays a positive mastery banner (`"0 Weaknesses Identified"`) when count is 0.

### Finding D3: Fabrication of Medical Learning Analytics
- **Root Cause:** The Readiness Meter displays `142 Attempted`, `78% Accuracy`, and `12 Concepts Mastered` as hardcoded numeric literals.
- **Impact:** Fabricating a nursing student's exam preparedness and pharmacology accuracy (82%) provides a false sense of security, directly violating clinical educational safety standards.
- **Severity:** **CRITICAL**
- **Required Change:** Hook `HomeScreen.tsx` into `useIntelligenceContext()` (`totalAttempts`, `globalAccuracy`) and `practiceRepository.getGlobalMasteryMetrics(uid)` (`mastered`, `improving`). Display zero/unattempted empty states when no quiz results exist.

---

## 4. Feature Integration Matrix

All interactive triggers on the Home Command Center were tested against the Expo Router architecture:

| Action Trigger | Visual CTA | Current Implementation | Target Route | Target Screen Exists? | Parameter Correctness | Functional Status | Failure Description |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :--- |
| **Continue Learning** | `Resume (6 min read)` | `router.push({ pathname: "/quiz", params: { type: "pyq", topic: "Hypovolemic Shock" } })` | `/quiz` | YES (`app/quiz.tsx`) | **BROKEN** | **PARTIAL FAILURE** | `"Hypovolemic Shock"` is not an indexed PYQ topic. Local search returns 0 items; falls through to unauthenticated LLM request. |
| **Mistake Bank** | `Review (5 min)` | `router.push("/mistake-bank")` | `/mistake-bank` | YES (`app/mistake-bank.tsx`) | **VALID** | **OPERATIONAL** | Route loads and correctly hydrates `practiceRepository.getActiveMistakes(userId)`. |
| **PYQ Practice** | `PYQ Practice` | `router.push({ pathname: "/quiz", params: { type: "pyq" } })` | `/quiz` | YES (`app/quiz.tsx`) | **BROKEN** | **FAILURE** | Missing `topic` parameter. `getQuestionsForTopic` returns `[]`; falls through to empty-prompt LLM call. |
| **1-Minute Drill** | `1-Min Drill` | `router.push("/practice-session")` | `/practice-session` | YES (`app/practice-session.tsx`) | **INCORRECT** | **DEGRADED** | Fails to pass `params: { mode: "CONCEPT_CHECK" }`. Defaults to standard `"MCQ"` mode. |
| **Dose Calculator** | `Dose Calc` | `router.push("/toolbox/drops-per-min")` | `/toolbox/drops-per-min` | YES (`app/toolbox/drops-per-min.tsx`) | **VALID** | **OPERATIONAL** | Route exists and renders calculator tool. |
| **AskAI Tutor** | `AskAI Tutor` | `router.push("/(tabs)/askai")` | `/(tabs)/askai` | YES (`app/(tabs)/askai.tsx`) | **VALID** | **OPERATIONAL** | Route exists and opens active AI tutor interface. |
| **Today's Focus** | `Test Yourself (4 Qs)` | `router.push({ pathname: "/quiz", params: { type: "concept", concept: "potassium-chloride-safety" } })` | `/quiz` | YES (`app/quiz.tsx`) | **INVALID** | **DEAD / CRASH** | `/quiz` does not accept `type: "concept"` or `concept`. Triggers blank prompt LLM request. |
| **Study Calendar** | Calendar Icon | `router.push("/dailytopics")` | `/dailytopics` | YES (`app/dailytopics.tsx`) | **VALID** | **OPERATIONAL** | Route exists and renders daily topic schedule with streak. |

---

## 5. Clinical Content Provenance

Inspection of the "IV Potassium Chloride Safety Rules" module:

1. **Content Text:**
   > *"Never administer as IV push or bolus. Always verify minimum urine output (>30 mL/hr) prior to infusion to prevent hyperkalemic cardiac arrest."*
   > - *Max Peripheral Rate: 10 mEq/hr*
   > - *Continuous ECG monitoring if >20 mEq/hr*
   > - *Strictly Prohibited: Direct Undiluted IV Push*
2. **Provenance Trace:**
   - **Repository Check:** Cross-referenced against `data/knowledge/concepts.json`, `topics.json`, and `data/practice/questions.json`. **Not found in any repository file.**
   - **Origin:** Directly extracted from Google Stitch UI mockup text (`screens/2f13a592740c4ec48184c313588df762`).
3. **Hardcoding Determination:**
   - **100% Hardcoded in UI Component.**
   - No dynamic retrieval, no translation support, and no versioning.
4. **Clinical Attribution & Governance:**
   - Visual attribution states `"Referenced: INC Syllabus 2024"`.
   - However, this reference is an unverified UI label. It lacks an internal `ContentMeta` verification block (`verifiedBy`, `verifiedDate`, `evidenceLevel`, `reviewStatus: "VERIFIED"`).
5. **Safety Determination:**
   - While the clinical statements are pharmacologically standard, presenting unanchored clinical protocols that trigger broken quiz actions violates clinical governance. It must be migrated into `concepts.json` under an approved topic (e.g., `Electrolyte Imbalances` or `Critical Care Pharmacology`) before production release.

---

## 6. Test Results

### 6.1 TypeScript Compilation
- **Command:** `npx tsc --noEmit`
- **Exit Code:** `0`
- **Result:** No compilation errors across all workspace files.

### 6.2 ESLint Validation
- **Command:** `npx eslint components/Home/HomeScreen.tsx constants/stitchTheme.ts`
- **Exit Code:** `0`
- **Result:** Clean. All initial warnings (cascading `setState` in effect, unused parameters, JSX unescaped entities) were successfully resolved.

### 6.3 Existing Unit Test Suite Investigation
- **Prior Failure Analysis:**
  - `npm test` exited with code `1`:
    ```
    npm error Missing script: "test"
    ```
  - **Root Cause:** `package.json` was missing `"test": "jest"` under `"scripts"`.
- **Direct Jest Invocation:**
  - **Command:** `npx jest`
  - **Exit Code:** `0`
  - **Execution Summary:**
    ```
    PASS backend/askai/__tests__/validation.test.ts (11.773 s)
    PASS backend/askai/__tests__/askV2.test.ts (12.364 s)
    PASS utils/calculators/__tests__/calculators.test.ts (12.875 s)
    PASS utils/api/__tests__/askaiV2.test.ts
    PASS __tests__/recommendation.test.ts

    Test Suites: 5 passed, 5 total
    Tests:       157 passed, 157 total
    Snapshots:   0 total
    Time:        17.524 s
    ```
  - **Coverage Assessment:** Existing test suites cover backend AI validation, calculation utilities, and recommendation algorithms. **No tests exist for the Home screen or its data hydration layer.**

### 6.4 Android Build Feasibility
- **Diagnostic:** `adb version` returned code `1` (`adb not recognized`). `$env:ANDROID_HOME` is unset.
- **Feasibility:** Native Android compilation cannot be performed locally without Android SDK tools configured on PATH. TypeScript and Jest verification confirm web/bundler-level viability.

---

## 7. Critical and High-Severity Issues

### Issue C1 (Critical): Fabricated Student Readiness Metrics
- **Impact:** Misrepresents actual student mastery, displaying 78% accuracy and 142 completed questions to unauthenticated or zero-attempt students.
- **Location:** `HomeScreen.tsx` lines 408–460.

### Issue C2 (Critical): Dead Parameter Contract on "Test Yourself" CTA
- **Impact:** Triggers an invalid `/quiz` invocation with empty topic name, causing external LLM API failures.
- **Location:** `HomeScreen.tsx` lines 384–393.

### Issue H1 (High): Persona Fabrication ("Priya")
- **Impact:** Replaces authentic user identities with a sample persona whenever `user.displayName` is null.
- **Location:** `HomeScreen.tsx` line 71.

### Issue H2 (High): Phantom Mistake Alerts
- **Impact:** Displays "3 Mistakes Due for Review" on fresh installs or network drops.
- **Location:** `HomeScreen.tsx` lines 34 & 61.

### Issue H3 (High): Unconfigured PYQ Launch
- **Impact:** Launching PYQ Practice without topic context causes empty query results and fallback degradation.
- **Location:** `HomeScreen.tsx` line 89.

---

## 8. Required Corrections (Pre-Release Checklist)

The following corrective modifications are required before production authorization:

1. **Bind Home to IntelligenceContext:**
   - Import `useIntelligenceContext()` into `HomeScreen.tsx`.
   - Wire `metricNumber` (Questions Attempted) to `intelligenceData.totalAttempts`.
   - Wire `accuracyNumberRow` to `intelligenceData.globalAccuracy`.
   - Wire `heroHeadline` to `intelligenceData.recommendedTopic || "Core Nursing Foundations"`.
2. **Bind Home to Mastery DAO:**
   - Import `practiceRepository` and `useAuth()`.
   - Wire `metricItem` (Concepts Mastered) to `practiceRepository.getGlobalMasteryMetrics(uid).mastered`.
3. **Eliminate Hardcoded "Priya" Fallback:**
   - Update `displayName` logic to fall back to `"Nurse"` or user email prefix.
4. **Conditional Mistake Alert Rendering:**
   - Initialize `mistakeCount` to `0`.
   - If `mistakeCount === 0`, render a positive reinforcement badge (`"All Weaknesses Resolved"`) or hide the alert block.
5. **Fix Action Parameter Routing:**
   - **PYQ Practice:** Route to `/practice` tab OR pass `recommendedTopic` as parameter.
   - **1-Min Drill:** Update params to `{ mode: "CONCEPT_CHECK" }`.
   - **Today's Focus:** Route to `/concept-detail` or `/practice-session` with a verified canonical concept ID from `concepts.json`.
6. **Package Script Resolution:**
   - Add `"test": "jest"` to `package.json` scripts.

---

## 9. Regression Risks

1. **Authentication Context Desynchronization:** `HomeScreen.tsx` currently maintains a standalone `onAuthStateChanged` listener rather than consuming `useAuth()`. If `AuthContext` performs cache eviction or user hydration, `HomeScreen` may fall out of sync.
2. **Offline Data Starvation:** If hardcoded demo fallbacks are removed without clean empty-state UI containers, the UI may render blank gaps or NaN indicators when offline.
3. **Layout Shift on Dynamic Text:** Real topic titles and user names vary significantly in length compared to static strings ("Priya", "Hypovolemic Shock"). Text wrapping and `numberOfLines={1}` constraints must be verified.

---

## 10. Final Recommendation

### Status: **NOT APPROVED**

**Justification:**  
While the Stitch design layout, styling tokens, and static syntax checks (`tsc`, `eslint`) pass completely, the component currently operates as an **unwired visual mock**. Releasing it to production in its current state would present fabricated medical progress data to real students and trigger broken navigation paths with empty API payloads.

**Next Steps:**  
Awaiting explicit user authorization to execute the six required corrections outlined in Section 8 to promote the Home Command Center from visual prototype to certified production-ready feature.

