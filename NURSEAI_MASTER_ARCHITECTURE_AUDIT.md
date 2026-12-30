# NURSEAI — MASTER ARCHITECTURE AUDIT

**Project:** `E:\NursesAI`  
**Audit Date:** 2026-12-30  
**Verdict:** **BLOCK (for major production release)** / **HEALTHY BASELINE (tooling & Gen 2 core pass checks)**  
**Scope:** Full-repository, read-only technical audit of application architecture, data flows, AI/RAG backend, security posture, accessibility, clinical calculators, and validation evidence. No source code was modified.

---

## 1. Skills Applied & Contribution

| Skill | Contribution to This Audit |
|---|---|
| `code-review-verification` | Enforced evidence-backed severity classification (file:line citations, confirmed vs. unverified distinction), independent diff/status inspection, and live verification runs before any verdict. |
| `security-engineering` | Guided trust-boundary review across Firebase Auth, Firestore isolation rules (`firestore-rules-fix.txt`), Express `verifyToken` middleware, client-side config handling, rate limiting, and AI input/output safety. |
| `accessibility-engineering` | Evaluated interactive components (`HomeScreen.tsx`, `PrimaryButton.tsx`, `ChatBubbleV2.tsx`, tab/navigation controls) against WCAG 2.2 AA touch-target, role, and label expectations (without auto-installing scanners). |
| `debugging-and-error-recovery` | Triaged the `npm run lint` (`expo lint`) exit code `1` sandbox `EPERM` error separately from actual ESLint conformance (`npx eslint --max-warnings 0`). |

*Note: Android CLI/device inspection and live automated browser/axe-core scans were not executed in this sandboxed, headless session and are explicitly recorded as unverified.*

---

## 2. Executive Architecture Summary

NurseAI is an **Expo SDK 57 / React Native 0.86 / TypeScript (strict)** mobile app for nursing exam preparation (NORCET / BSc Nursing) using **Expo Router**, **NativeWind v4**, **Firebase Auth & Cloud Firestore**, and an **Express 5 + OpenAI (`gpt-4.1-mini`)** backend deployed on Render.

The defining architectural reality is a **coexisting two-generation split**:

- **Generation 1 (Legacy PYQ & AI Quiz):** `quiz.tsx`, `topicDetail.tsx`, `dailytopics.tsx`, `notes.tsx`, `askai.tsx`, `IntelligenceContext`, `useRetention`, `data/pyq/*`, `data/quickLearnNotes.json` → Firestore [/plan](slashCommand;plan)`quizResults`, `topicProgress`, `mistakeBank`, `meta/retention`, `messages`, `feedback`.
- **Generation 2 ("Product B" Concept-Anchored Backbone):** `learn.tsx`, `topics.tsx`, `concepts.tsx`, `concept-detail.tsx`, `practice.tsx`, `practice-session.tsx`, `practice-results.tsx`, `mistake-bank.tsx`, `mistake-detail.tsx`, `progress.tsx`, `knowledgeRepository`, `practiceRepository`, `masteryEngine`, `mistakeBank` → Firestore `attempts`, `mistakes`, `mastery`.

The untracked `components/Home/HomeScreen.tsx` (1,582 lines) currently acts as an **unstable bridge** pulling from *both* generations (`IntelligenceContext` + `mistakeBank` + `practiceRepository.getGlobalMasteryMetrics`).

---

## 3. System Architecture Diagram

```mermaid
flowchart TD
    Entry["expo-router/entry -> app/_layout.tsx"]
    Entry --> Fonts["expo-font (16 weights) + SplashScreen"]
    Entry --> Guard["onAuthStateChanged #1 (route guard)"]
    Entry --> AuthP["AuthProvider (onAuthStateChanged #2)"]
    AuthP --> IntelP["IntelligenceProvider (onAuthStateChanged #3)"]
    IntelP --> Stack["Expo Router Stack"]

    Stack --> Login["/login"]
    Stack --> Tabs["/(tabs) - initialRouteName: learn"]
    Stack --> Gen2["Gen 2: /topics, /concepts, /concept-detail, /practice-session, /practice-results, /mistake-bank, /mistake-detail"]
    Stack --> Gen1["Gen 1: /topicDetail, /notes, /dailytopics, /quiz"]
    Stack --> Toolbox["/toolbox/* (6 calculators + 4 references)"]

    AuthP -->|"loadUserProgress(uid)"| PR["practiceRepository (in-memory Maps)"]
    PR <-->|"runTransaction / getDocs"| FS_G2[("Firestore: attempts, mistakes, mastery")]
    IntelP -->|"getDocs(limit 50)"| FS_G1[("Firestore: quizResults, topicProgress, mistakeBank")]
    Tabs --> AskAI["/(tabs)/askai"]
    AskAI -->|"Bearer ID Token"| API["Express 5 Backend (nursesai.onrender.com)"]
    API -->|"verifyIdToken"| FBA["Firebase Admin SDK"]
    API -->|"gpt-4.1-mini"| OAI["OpenAI API"]
```

---

## 4. Data-Flow Diagram

```mermaid
flowchart LR
    subgraph Local["Bundled Static JSON"]
        K["data/knowledge/*.json (13 subj, 64 topics, 128 concepts, 236 mnemonics)"]
        PQ["data/practice/questions.json (227 items)"]
        PYQ["data/pyq/chunks/*.json (227 indexed; 9 pharm quarantined)"]
        QLN["data/quickLearnNotes.json (236 notes)"]
    end

    subgraph Mem["Client Memory"]
        PR["practiceRepository Maps"]
        PC["pyq chunkCache"]
    end

    subgraph DB["Cloud Firestore (users/{uid}/...)"]
        G2["attempts / mistakes / mastery"]
        G1["quizResults / topicProgress / mistakeBank"]
        Meta["meta/retention"]
        Chat["messages / feedback"]
    end

    K --> LearnUI["Gen 2 Learn"]
    PQ --> PracticeUI["Gen 2 Practice"]
    PracticeUI -->|"runTransaction"| G2
    G2 -->|"hydrate on sign-in"| PR
    PR --> PracticeUI
    PYQ --> PC --> QuizUI["Gen 1 Quiz & AskAI /ask retrieval"]
    QLN --> NotesUI["Gen 1 Notes"]
    QuizUI -->|"writeBatch"| G1
    QuizUI -->|"setDoc merge"| Meta
    G1 -->|"limit 50"| Intel["IntelligenceContext"]
    AskAI -->|"addDoc"| Chat
```

---

## 5. Validation Results (Executed 2026-12-30)

| Command | Exit Code | Result | Notes |
|---|---|---|---|
| `npx tsc --noEmit` | `0` | **PASS** | 0 TypeScript errors (`strict: true`). |
| `npx eslint app components context data hooks utils backend --max-warnings 0` | `0` | **PASS** | 0 errors, 0 warnings across all source directories. |
| `npm run lint` (`expo lint`) | `1` | **ENV BLOCKED** | Expo CLI telemetry failed with `EPERM` opening `C:\Users\kshit\.expo\state.json` inside sandbox. Not a code lint failure. |
| `npm test` (`jest`) | `0` | **PASS** | **5/5 suites, 157/157 tests passed** (54.3s). |
| `npx jest --listTests` | `0` | **PASS** | Confirmed all 5 test files discovered. |
| `git status -s` | `0` | **INFO** | Modified: `app/(tabs)/index.tsx`, `package.json`, `tailwind.config.js`. Untracked: `NURSEAI_HOME_H1_1_CERTIFICATION.md`, `components/Home/HomeScreen.tsx`, `components/HomeScreen.tsx`, `constants/stitchTheme.ts`. |

### Passing Jest Test Suites
1. `backend/askai/__tests__/validation.test.ts`
2. `backend/askai/__tests__/askV2.test.ts`
3. `utils/calculators/__tests__/calculators.test.ts`
4. `utils/api/__tests__/askaiV2.test.ts`
5. `__tests__/recommendation.test.ts`

*Unverified:* Android native build/runtime, live Firebase Console deployed security rules, live Render `/ask` & `/ask-v2` uptime, and automated WCAG/screen-reader audits.

---

## 6. Prioritized Findings (P0–P3)

### P0 — Critical (Data Loss, Misleading Clinical/AI State, Core Broken Flows)
1. **AskAI legacy `/ask` fallback persists empty assistant messages to Firestore** (`app/(tabs)/askai.tsx:172-177, 283-288`) — *Confirmed.* `aiMessage` is initialized with `content: ""` for typewriter rendering, and `addDoc` writes `aiMessage` instead of `fullText`, permanently losing conversation history on reload.
2. **`/ask-v2` production retrieval seam is unwired** (`backend/server.js:189`, `backend/askai/askV2Handler.ts:24`) — *Confirmed.* `createAskV2Route(openai)` receives no `getRetrievalContext` callback (defaults to `() => []`), so `quiz` and `clinicalReference` modes always return `SAFETY_REFUSAL` in production while `summary`/`fullAnswer` run with empty evidence context.
3. **Dual, incompatible mistake & mastery sources of truth** (`data/practice/repository.ts`, `app/quiz.tsx`, `context/IntelligenceContext.tsx`, `components/Home/HomeScreen.tsx:130-165`) — *Confirmed.* `mistakes` (per-concept, 2 consecutive correct) and `mistakeBank` (per-question hash, 1 correct clears) are completely disconnected; `HomeScreen` takes `Math.max(serverCount, cachedActive.length)` and navigates to Gen 2 `/mistake-bank`.

### P1 — High (Broken UX, Missing Core Capabilities, Security/Clinical Governance)
4. **`TeachMeView` fakes an AI tutor using `setTimeout`** (`components/learn/TeachMeView.tsx:35-65`) — *Confirmed.* Displays an `AI_GENERATED` badge and "Ask NurseAI Tutor" input, but returns a deterministic template string echoing static concept/topic content after 800ms.
5. **No User Profile, Settings, or Sign-Out screen; Home avatar causes redirect loop** (`app/`, `components/Home/HomeScreen.tsx:286`) — *Confirmed.* Avatar button calls `router.push("/login")`, which `app/_layout.tsx` immediately redirects back to `/(tabs)` for authenticated users.
6. **Hardcoded clinical protocol card with no repository provenance** (`components/Home/HomeScreen.tsx:555-623`) — *Confirmed.* "IV Potassium Chloride Safety Rules" and "INC Nursing Safety Protocol" are hardcoded inside JSX; its "Test Yourself (4 Qs)" button launches generic `CONCEPT_CHECK` rather than IV Potassium Chloride questions.
7. **No backend rate limiting, retry/backoff, or AI telemetry** (`backend/server.js`, `backend/askai/askV2Handler.ts`) — *Confirmed.* Authenticated users can trigger unbounded OpenAI calls. Errors return raw `err.message` to clients.
8. **Live Firestore security rules unverified in repo** (`firestore-rules-fix.txt`) — *Unverified.* Only a `.txt` snippet exists rather than a tracked/deployed `firestore.rules` file.

### P2 — Medium (Reliability, Architecture, Data Integrity, Accessibility)
9. **Hardcoded backend URL in AskAI** (`app/(tabs)/askai.tsx:143, 255`, `utils/api/askaiV2.ts:56`) — *Confirmed.* Ignores `EXPO_PUBLIC_API_URL`, unlike `quiz.tsx` and `dailytopics.tsx`.
10. **Fragile JSON parsing for AI-generated quizzes** (`app/quiz.tsx:154-156`, `app/dailytopics.tsx:86-88`) — *Confirmed.* Uses `lastIndexOf("}") + 1` slicing + `JSON.parse` on free-form `/ask` prose instead of structured outputs.
11. **Triple `onAuthStateChanged` listeners & blocking startup hydration** (`app/_layout.tsx:62`, `context/AuthContext.tsx:27`, `context/IntelligenceContext.tsx:59`) — *Confirmed.* Full-screen `ActivityIndicator` blocks app startup until Firestore `mastery`/`mistakes` resolve.
12. **`createdAt` overwritten on `mistakeBank` merge** (`app/quiz.tsx:246-256`) — *Confirmed.* Sets `createdAt: serverTimestamp()` inside `{ merge: true }`, contradicting the inline comment.
13. **Hardcoded `timeSpentSeconds: 10` & unpolyfilled `crypto.randomUUID()` risk** (`app/practice-session.tsx:114-123`) — *Confirmed / Suspected RN runtime risk.*
14. **Duplicate PYQ chunk & quarantined Pharmacology** (`data/pyq/safe-report.md`, `data/pyq/manifest.json`) — *Confirmed.* `Fundamentals` is counted twice (63+63); `Pharmacology` has 9 records with 0 safe (excluded from `manifest.json`).
15. **Hardcoded mock-test schedule & offline-broken Unsplash avatar** (`components/Home/HomeScreen.tsx:292, 725-754`) — *Confirmed.* `isAlertSubscribed` toggle is purely local state; avatar uses an external URL instead of bundled `assets/images/nurse-avatar.png`.
16. **Accessibility gaps** (`components/ui/PrimaryButton.tsx:61-78`, `components/AskAI/ChatBubbleV2.tsx:155-177`, `components/Home/HomeScreen.tsx`) — *Confirmed.* Missing `accessibilityRole`/`accessibilityLabel` on several icon/feedback/action buttons; contrast unverified on dark Stitch cards.

### P3 — Low (Maintainability, Cleanup, Polish)
17. **Competing design token systems** (`constants/colors.ts`, `constants/theme.ts`, `constants/stitchTheme.ts`, Tailwind config) — Light-first tabs vs. dark Stitch Home vs. black `notes.tsx` vs. dark `#0B0F1A` Toolbox header.
18. **Duplicated `askAI()` / `askAIWithPrompt()` (~100 lines)** and uncleaned typewriter `setInterval` (`app/(tabs)/askai.tsx`).
19. **Unpersisted `DailyTopics` XP & broken retry on passed topic** (`app/dailytopics.tsx:128, 224`).
20. **Unreferenced / stray files:** `backend/a.ts`, `backend/b.ts`, `components/HomeScreen.tsx` shim, `data/pyqData.json`.

---

## 7. Clinical Calculators Assessment
All 6 pure functions in `utils/calculators/` were inspected directly and pass unit tests (`utils/calculators/__tests__/calculators.test.ts`):
- `iv_drip_rate.ts` (`(vol × dropFactor) / timeMin`), `ml_per_hour.ts` (`vol / timeHr`), `drops_per_min.ts` (`(rate × dropFactor) / 60`): Formulas mathematically sound, rounded appropriately, finite/positive/max-range checks enforced, UX threshold notices clearly labeled as product guidance rather than clinical laws.
- `temperature.ts`: Exact SI formulas (`°C ↔ °F`), 1-decimal rounding, physiological extreme notices (<35°C, >42°C).
- `weight.ts`: Uses `2.2046` (`0.5–500 kg` / `1.1–1102 lbs`). Minor precision note: exact factor is `2.20462262`.
- `unit_conversion.ts`: Intentionally excludes high-risk conversions (`mEq ↔ mg`, `IU ↔ mg`, household units, `g ↔ mcg`). **Strong safety design.**

---

## 8. Recommended Next Steps (Sequenced)
1. **Immediate (P0):** Fix `askai.tsx` Firestore persistence (`content: fullText`), decide authoritative single source of truth for mistakes/mastery (recommend standardizing on Gen 2 `practiceRepository`), and wire or feature-flag `/ask-v2` retrieval clearly.
2. **Short-term (P1):** Add a real Profile/Settings/Sign-Out screen (fix Home avatar route), either connect `TeachMeView` to `/ask-v2` or relabel it honestly as "Guided Concept Summary", and externalize/verify `IV Potassium Chloride` content via `knowledgeRepository`.
3. **Medium-term (P2):** Unify `EXPO_PUBLIC_API_URL`, add backend rate limiting + proper error sanitization, replace brittle quiz JSON slicing with structured schema output, consolidate auth listeners, and track `firestore.rules` in source control.
4. **Cleanup (P3):** Converge on one design token system, deduplicate `askAI` handlers, persist/remove DailyTopics XP, and remove stray files (`backend/a.ts`, `backend/b.ts`).
