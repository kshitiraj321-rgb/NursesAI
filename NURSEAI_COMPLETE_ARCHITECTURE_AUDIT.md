# NURSEAI — COMPLETE PROJECT RECONNAISSANCE & ARCHITECTURE AUDIT

**Project Directory:** `E:\NursesAI`  
**Audit Date:** 2026-12-30  
**Scope:** Read-only full-repository investigation (Phases 1–5). No source code was modified.  
**Git Working Tree Status (at audit time):**
- Modified: `app/(tabs)/index.tsx`, `package.json`, `tailwind.config.js`
- Untracked: `NURSEAI_HOME_H1_1_CERTIFICATION.md`, `components/Home/HomeScreen.tsx`, `components/HomeScreen.tsx`, `constants/stitchTheme.ts`

---

## Executive Summary

NurseAI is an **Expo SDK 57 / React Native 0.86 / TypeScript** nursing exam preparation app (targeting NORCET / BSc Nursing) backed by **Firebase Authentication**, **Cloud Firestore**, and an **Express 5 + OpenAI (`gpt-4.1-mini`) backend** deployed on Render (`https://nursesai.onrender.com`).

The single most important architectural finding is that **the repository contains two parallel, partially overlapping generations of the app**:

1. **Generation 1 (Legacy PYQ & AI Quiz Architecture)** — `quiz.tsx`, `topicDetail.tsx`, `dailytopics.tsx`, `notes.tsx`, `askai.tsx`, `IntelligenceContext`, `useRetention`, `data/pyq/*`, `data/quickLearnNotes.json`. Writes to Firestore collections `quizResults`, `topicProgress`, `mistakeBank`, `meta/retention`, `messages`, and `feedback`.
2. **Generation 2 ("Product B" Concept-Anchored Knowledge Backbone)** — `learn.tsx`, `topics.tsx`, `concepts.tsx`, `concept-detail.tsx`, `practice.tsx`, `practice-session.tsx`, `practice-results.tsx`, `mistake-bank.tsx`, `mistake-detail.tsx`, `progress.tsx`, `knowledgeRepository`, `practiceRepository`, `masteryEngine`, `mistakeBank`. Writes to Firestore collections `attempts`, `mistakes`, and `mastery`.

Because both systems coexist without a unified data layer, the app currently exhibits **split sources of truth** (two mistake banks, two mastery/progress systems, two quiz flows, two different Home/Learn entry experiences), **non-production stubs disguised as live AI** (`TeachMeView.tsx` uses `setTimeout` instead of an LLM), an **unwired V2 RAG backend** (`backend/server.js` passes no retrieval context to `/ask-v2`), and a **critical persistence bug** in legacy AskAI (`app/(tabs)/askai.tsx` writes `content: ""` to Firestore for legacy `/ask` responses).

---

## PHASE 1 — REPOSITORY RECONNAISSANCE

### Tech Stack & Core Configuration
| Layer | Technology / Version | Config File |
|---|---|---|
| Framework | Expo `~57.0.22`, React `19.2.3`, React Native `0.86.3` | `app.json`, `package.json` |
| Routing | Expo Router `~57.0.21` (`typedRoutes: true`, `reactCompiler: true`) | `app.json`, `app/_layout.tsx` |
| Styling | NativeWind `^4.2.3`, Tailwind CSS `^3.4.19` | `tailwind.config.js`, `metro.config.js`, `global.css` |
| Language | TypeScript `~6.0.3` (`strict: true`, `@/*` path alias) | `tsconfig.json` |
| State & Data | React Context + module-level in-memory stores + Firestore SDK `^12.11.0` | `firebase.ts`, `context/*`, `data/*` |
| Local Persistence | `@react-native-async-storage/async-storage` `2.2.0` (Firebase Auth persistence) | `firebase.ts` |
| HTTP Client | `axios` `^1.15.0` | `app/(tabs)/askai.tsx`, `app/dailytopics.tsx`, `app/quiz.tsx`, `utils/api/askaiV2.ts` |
| Backend | Node.js ESM, Express `^5.2.1`, `firebase-admin` `^13.8.0`, `openai` `^6.33.0` | `backend/package.json`, `backend/server.js` |
| Testing | Jest `^29.7.0`, `jest-expo` `^57.0.5` | `package.json` (`"test": "jest"`) |
| CI / Build | EAS Build (`development`, `preview` APK, `production`) + GitHub Actions Android release APK workflow | `eas.json`, `.github/workflows/build-apk.yml` |

### Application Entry Points
- **Client entry:** `expo-router/entry` (`package.json` `"main"`) → `app/_layout.tsx` → `app/(tabs)/_layout.tsx` (defaults to `initialRouteName="learn"`).
- **Backend entry:** `backend/server.js` (Express server on port `3000`).
- **Build identity:** Android package `com.kshitij.nurseai`, URL scheme `nursesai`, `userInterfaceStyle: "automatic"`.

### Directory Map & Responsibilities
```text
E:\NursesAI
├── app/                          # Expo Router file-based screens & layouts
│   ├── _layout.tsx               # Root layout: fonts, splash screen, auth redirect guard, providers
│   ├── login.tsx                 # Email/password sign-in, signup, password reset
│   ├── (tabs)/                   # Bottom tab navigator (3 visible tabs + 3 hidden routes)
│   │   ├── _layout.tsx           # Visible: learn, practice, toolbox | Hidden (href: null): index, askai, progress
│   │   ├── index.tsx             # Route wrapper rendering components/Home/HomeScreen.tsx
│   │   ├── learn.tsx             # Gen 2 Knowledge Backbone browser (default tab)
│   │   ├── practice.tsx          # Gen 2 Practice hub (recommendations, mistakes, spaced review, 4 modes)
│   │   ├── toolbox.tsx           # Deterministic clinical calculators & references registry
│   │   ├── askai.tsx             # AI chat tutor (V2 with legacy /ask fallback)
│   │   └── progress.tsx          # Gen 2 Global concept mastery dashboard
│   ├── topics.tsx                # Gen 2 Subject → Topics list
│   ├── concepts.tsx              # Gen 2 Topic → Concepts list + mastery pills
│   ├── concept-detail.tsx        # Gen 2 Concept viewer (Quick Revision | Full Answer | Teach Me)
│   ├── practice-session.tsx      # Gen 2 Active retrieval engine (4 modes + spaced review)
│   ├── practice-results.tsx      # Gen 2 Ephemeral session summary
│   ├── mistake-bank.tsx          # Gen 2 Active/resolved mistake list
│   ├── mistake-detail.tsx        # Gen 2 Latest failed question + explanation + retry
│   ├── topicDetail.tsx           # Gen 1 Legacy PYQ/AI topic launcher
│   ├── notes.tsx                 # Gen 1 Quick-learn notes viewer
│   ├── dailytopics.tsx           # Gen 1 AI-generated daily topic → quiz → streak flow
│   ├── quiz.tsx                  # Gen 1 PYQ / AI-generated / legacy mistakeBank quiz engine
│   └── toolbox/                  # 6 calculator screens + 4 clinical reference screens + Stack layout
├── components/
│   ├── AskAI/                    # Chat UI (AskAIHeader, ChatBubble, ChatBubbleV2, ChatInput, CitationCard, TypingIndicator)
│   ├── DailyTopics/              # StreakPopup animation modal
│   ├── Home/                     # HomeScreen.tsx (Stitch redesign, untracked) + legacy widgets (AskAIFAB, DailyFocusCard, HomeHeader, ProgressCard, QuickActions, ToolboxWidget)
│   ├── HomeScreen.tsx            # Re-export shim pointing to ./Home/HomeScreen (untracked)
│   ├── Shared/QuizView.tsx       # Gen 1 quiz renderer (used by quiz.tsx and dailytopics.tsx)
│   ├── learn/                    # Gen 2 learn views (QuickRevisionView, FullAnswerView, TeachMeView, TrustBadge, cards)
│   ├── practice/                 # Gen 2 question cards (ConceptCheckCard, McqCard, MnemonicRecallCard, CaseRecognitionCard, FeedbackBanner, MistakeListItem, ModeCard)
│   └── ui/                       # Shared design-system primitives (AppScreen, AppHeader, GlassCard, PrimaryButton, Pill, BottomSheet, etc.)
├── constants/                    # Competing design token files (colors.ts, theme.ts, stitchTheme.ts, typography.ts, spacing.ts, radius.ts, shadows.ts, motion.ts)
├── context/
│   ├── AuthContext.tsx           # Firebase Auth listener + triggers practiceRepository.loadUserProgress(uid) / clearLocalCache()
│   └── IntelligenceContext.tsx   # Reads users/{uid}/quizResults (limit 50) and computes topicStats, weakestTopic, recommendedTopic
├── hooks/
│   ├── useIntelligence.ts        # Thin wrapper around IntelligenceContext
│   ├── useRetention.ts           # Real-time Firestore listener on users/{uid}/meta/retention
│   └── use-color-scheme(.web).ts # Theme scheme helpers
├── data/
│   ├── knowledge/                # Gen 2 structured curriculum: 13 subjects, 64 topics, 128 concepts, 236 mnemonics + repository.ts
│   ├── practice/                 # Gen 2 practice bank (227 questions) + repository.ts + masteryEngine.ts + mistakeBank.ts
│   ├── pyq/                      # Gen 1 PYQ chunks (227 total across 7 manifest chunks; pharmacology.json exists but isn't in manifest) + raw .one/.pdf sources + repository.ts
│   ├── norcetSubjects.ts         # Canonical NORCET subject/subcategory taxonomy used by PYQ alias mapping
│   ├── quickLearnNotes.json      # Gen 1 notes: 8 subjects, 164 topics, 236 notes (+ quickLearnIndex.json)
│   ├── pyqData.json              # Legacy monolithic PYQ file
│   └── types/                    # Domain contracts (knowledge.ts, practice.ts)
├── utils/
│   ├── api/askaiV2.ts            # Typed client for POST /ask-v2
│   ├── calculators/              # Deterministic pure functions for 6 clinical calculators + tests
│   └── hash.ts                   # cyrb53 hash used to generate Gen 1 mistakeBank IDs
├── backend/
│   ├── server.js                 # Express 5 server: Firebase token verification, /ask (legacy), /ask-v2
│   ├── askai/                    # V2 contracts, validation.ts, mockRetrieval.ts, askV2Handler.ts + Jest tests
│   └── a.ts, b.ts                # Stray 1-line scratch files
├── scripts/                      # Data ingestion/sanitization/phase verification scripts (.js/.cjs/.py/.ts)
├── assets/images/                # Icons, splash, avatars, default Expo template images
├── manual_docs/                  # Existing design/architecture markdown documentation
├── __tests__/                    # recommendation.test.ts (Gen 2 practice recommendation tests)
├── firebase.ts                   # Firebase App, Auth (AsyncStorage persistence), Firestore initialization
└── firestore-rules-fix.txt       # Proposed Firestore security rules (users/{userId}/{document=**})
```

### Existing Test Suites (5 total)
1. `__tests__/recommendation.test.ts`
2. `backend/askai/__tests__/askV2.test.ts`
3. `backend/askai/__tests__/validation.test.ts`
4. `utils/api/__tests__/askaiV2.test.ts`
5. `utils/calculators/__tests__/calculators.test.ts`

*(Note: `backend/package.json` has no real test script configured; root `npm test` runs Jest.)*

---

## PHASE 2 — APPLICATION ARCHITECTURE

### System Architecture Diagram
```mermaid
flowchart TD
    Entry["expo-router/entry -> app/_layout.tsx"]
    Entry --> Fonts["Font Loading & Splash Screen"]
    Entry --> RootAuth["onAuthStateChanged (auth guard)"]
    Entry --> AuthProvider["AuthProvider (context/AuthContext.tsx)"]
    AuthProvider --> IntelProvider["IntelligenceProvider (context/IntelligenceContext.tsx)"]
    IntelProvider --> Stack["Expo Router Stack"]

    Stack --> Login["/login"]
    Stack --> Tabs["/(tabs) (initialRouteName: learn)"]
    Stack --> Gen2Routes["Gen 2 Screens (topics, concepts, concept-detail, practice-session, practice-results, mistake-bank, mistake-detail)"]
    Stack --> Gen1Routes["Gen 1 Screens (topicDetail, notes, dailytopics, quiz)"]
    Stack --> ToolboxRoutes["/toolbox/* (6 calculators + 4 references)"]

    AuthProvider -->|"loadUserProgress(uid)"| PracticeRepo["practiceRepository (in-memory Maps + Firestore)"]
    IntelProvider -->|"getDocs(quizResults, limit 50)"| Firestore[("Cloud Firestore")]
    PracticeRepo -->|"runTransaction / getDocs"| Firestore
    Tabs --> AskAI["/(tabs)/askai"]
    AskAI -->|"Bearer ID Token"| Backend["Express Backend (nursesai.onrender.com)"]
    Backend -->|"verifyIdToken"| FBAdmin["Firebase Admin SDK"]
    Backend -->|"chat.completions (gpt-4.1-mini)"| OpenAI["OpenAI API"]
```

### 1. Initialization & Provider Hierarchy
- `app/_layout.tsx` loads 4 font families (`Inter`, `PlusJakartaSans`, `Montserrat`, `PlayfairDisplay` — 16 weights total), prevents splash auto-hide, attaches its own `onAuthStateChanged` listener to gate routing between `/login` and `/(tabs)`, and mounts:
  1. `AuthProvider` (`context/AuthContext.tsx`)
  2. `IntelligenceProvider` (`context/IntelligenceContext.tsx`)
  3. `Stack` (`headerShown: false`)
- **Note:** `onAuthStateChanged` is registered **three separate times** (`app/_layout.tsx`, `AuthContext.tsx`, and `IntelligenceContext.tsx`).
- Because `AuthProvider` renders a full-screen blocking `ActivityIndicator` while `loading === true` (which waits on `practiceRepository.loadUserProgress(u.uid)`), **every app startup blocks the UI until Firestore responds for `mastery` and `mistakes`**.

### 2. Navigation & Route Structure
- Visible bottom tabs (`app/(tabs)/_layout.tsx`): **Learn** (default), **Practice**, **Toolbox**.
- Hidden tab routes (`href: null`, still navigable via `router.push`): **`/` (Home)**, **`/askai`**, **`/progress`**.
- **Design aesthetic mismatch:** The tab bar and Gen 2 screens use a light-first clinical pine/white palette (`#0F766E`, `#FFFFFF`), while `HomeScreen.tsx` uses a dark Stitch navy/mint palette (`#09141E`, `#4EDEA3`), `notes.tsx` uses pure black (`#000000`), and `app/toolbox/_layout.tsx` configures a dark header (`#0B0F1A`).

### 3. State Management
- **React Context:** `AuthContext` (`user`, `loading`, `uid`) and `IntelligenceContext` (`data`, `loading`, `error`, `refresh`).
- **Module-level mutable singleton:** `practiceRepository` stores `attemptsStore`, `mistakeStore`, `masteryStore`, `activeHydrationUserId`, `isHydrationComplete`, `hydrationError`, and `latestSessionResult` in module scope. Components read it synchronously during render—meaning **cache updates do not automatically trigger React re-renders** unless navigation or parent state changes.
- **Local component state:** Used inside screens for forms, active quiz/session indices, and AskAI chat messages.

### 4. Authentication, Data Ownership & Isolation
- Firebase Auth uses `initializeAuth` with `getReactNativePersistence(AsyncStorage)`.
- Firestore paths are scoped under `users/{uid}/...`.
- `firestore-rules-fix.txt` enforces `request.auth != null && request.auth.uid == userId` on `/users/{userId}/{document=**}`. *(Note: this is a `.txt` note in the repo, not a `firestore.rules` deployment file; live deployed rules could not be verified from the repo alone.)*
- `AuthContext` clears `practiceRepository`'s in-memory cache on sign-out, and `loadUserProgress(userId)` includes a stale-hydration guard (`activeHydrationUserId !== userId`) to prevent cross-account cache bleed during rapid account switches.
- Backend endpoints `/ask` and `/ask-v2` enforce Firebase ID token verification via `verifyToken` middleware (`admin.auth().verifyIdToken(token)`).

### 5. Offline Behaviour & Error Handling
- **Gen 2 `practiceRepository.recordAttempt`:** Uses a Firestore `runTransaction`; on failure it catches the error, returns `persistenceError`, and updates in-memory stores locally (session survives, durable history does not). `practice-results.tsx` surfaces a partial-persistence warning banner.
- **Gen 2 `loadUserProgress`:** If offline/failing on boot, marks hydration status `ERROR` and clears the in-memory cache (no AsyncStorage offline persistence for mastery/mistakes).
- **Gen 1 `quiz.tsx` / `dailytopics.tsx` / `askai.tsx`:** Errors are logged to console and replaced with generic friendly messages ("high demand"); no structured retry queue or offline persistence.

### 6. Key Structural Issues & Duplication
- **Dual Mistake & Mastery Systems:** Gen 1 writes to `mistakeBank`, `quizResults`, `topicProgress`; Gen 2 writes to `mistakes`, `mastery`, `attempts`.
- **Duplicate HomeScreen entry:** `components/Home/HomeScreen.tsx` (1,582 lines) + re-export shim `components/HomeScreen.tsx`.
- **Duplicated functions:** `askAI()` and `askAIWithPrompt()` in `app/(tabs)/askai.tsx` duplicate ~100 lines of API + typewriter + Firestore persistence logic.
- **Hardcoded backend URL:** `https://nursesai.onrender.com` is hardcoded in `app/(tabs)/askai.tsx` and `utils/api/askaiV2.ts`, whereas `quiz.tsx` and `dailytopics.tsx` respect `process.env.EXPO_PUBLIC_API_URL`.
- **Competing design token systems:** `constants/colors.ts` (dark `#091A20` / `#86EFAC`), `constants/theme.ts` (Expo starter), `constants/stitchTheme.ts` (dark `#09141E` / `#4EDEA3`), and inline Tailwind tokens (`clinical-pine`, `warm-bg`, `navy`).
- **Stray / unreferenced files:** `backend/a.ts`, `backend/b.ts`, `data/pyqData.json`, `data/pyq/chunks/pharmacology.json` (not in `manifest.json`).

---

## PHASE 3 — FEATURE-BY-FEATURE FUNCTIONAL AUDIT

| Feature | Route(s) | Main Files | Data Source(s) | Status | Key Findings / Tech Debt |
|---|---|---|---|---|---|
| **Home / Command Center** | `/(tabs)/index` | `components/Home/HomeScreen.tsx` | `AuthContext`, `IntelligenceContext`, `practiceRepository`, Firestore `meta/retention` & `mistakeBank` | **Partially Functional** (untracked/WIP) | Hidden from tab bar (`href: null`). Mixes Gen 1 (`IntelligenceContext`, `mistakeBank`) and Gen 2 (`practiceRepository.getGlobalMasteryMetrics`). Dark Stitch UI conflicts with light-first tabs. Untracked in git. |
| **Learn** | `/(tabs)/learn`, `/topics`, `/concepts`, `/concept-detail` | `learn.tsx`, `topics.tsx`, `concepts.tsx`, `concept-detail.tsx`, `QuickRevisionView`, `FullAnswerView`, `TeachMeView` | `knowledgeRepository` (local JSON: 13 subjects, 64 topics, 128 concepts, 236 mnemonics) + `practiceRepository` pills | **Functional** (except Teach Me) | Clean Gen 2 flow. **"Continue Learning" always points to `subjects[0] → topics[0] → concepts[0]`** rather than actual user progress. `TeachMeView` is a **mocked `setTimeout` response** disguised as AI. |
| **Practice (Gen 2)** | `/(tabs)/practice`, `/practice-session`, `/practice-results` | `practice.tsx`, `practice-session.tsx`, `practice-results.tsx`, 4 card components | `practiceRepository` (227 local questions) + Firestore `attempts`/`mastery`/`mistakes` | **Functional** | Well-typed 4-mode active retrieval loop (`CONCEPT_CHECK`, `MCQ`, `MNEMONIC_RECALL`, `CASE_RECOGNITION`) with anti-cheat confirm flow, idempotency guard, and spaced review. **Bug:** `practice-session.tsx` uses `crypto.randomUUID()` which may require polyfill on some RN runtimes; `timeSpentSeconds` is hardcoded to `10`. Results are ephemeral (lost on restart). |
| **PYQ System (Gen 1)** | `/topicDetail`, `/quiz?type=pyq` | `topicDetail.tsx`, `quiz.tsx`, `data/pyq/repository.ts` | `data/pyq/chunks/*.json` (227 indexed PYQs) | **Functional** | Lazily imports subject chunks and filters via `isQuizReadyPyq`. `pharmacology.json` exists on disk but is missing from `manifest.json`. Disconnected from Gen 2 `mastery`/`mistakes`. |
| **AI-Generated Practice** | `/quiz` (no `type=pyq`), `/dailytopics` | `quiz.tsx`, `dailytopics.tsx`, `QuizView.tsx` | `POST /ask` (`gpt-4.1-mini`) | **Partially Functional** | Fragile JSON parsing via string slicing (`lastIndexOf("}") + 1` + `JSON.parse`). No schema validation or structured output (`response_format`). Bypasses `/ask-v2` safety gates. |
| **Quiz Engine (Gen 1)** | `/quiz` | `app/quiz.tsx`, `components/Shared/QuizView.tsx` | PYQ chunks, `/ask`, or Firestore `mistakeBank` | **Functional** | Saves batch to `quizResults`, `topicProgress`, `meta/retention`, and `mistakeBank`. Note: `saveResult` sets `createdAt: serverTimestamp()` with `merge: true`, which **overwrites `createdAt` on updates** despite the inline comment claiming otherwise. |
| **Mistake Bank (Dual)** | Gen 2: `/mistake-bank`, `/mistake-detail` · Gen 1: `/quiz?type=mistake` | `mistake-bank.tsx`, `mistake-detail.tsx`, `data/practice/mistakeBank.ts`, `utils/hash.ts` | Gen 2: `users/{uid}/mistakes` · Gen 1: `users/{uid}/mistakeBank` | **Functional (Split)** | **Two incompatible systems:** Gen 2 tracks per-concept (`2 consecutive correct` to resolve, cannot show user's exact wrong answer); Gen 1 tracks per-question hash (`mastered: boolean`, 1 correct clears it). |
| **Daily Learning / Daily Topics** | `/dailytopics` | `app/dailytopics.tsx`, `StreakPopup.tsx`, `QuizView.tsx` | `POST /ask` + Firestore `meta/retention` | **Partially Functional** | Defaults to `"Injection Techniques"`. Fetches AI summary → generates 5-MCQ AI quiz → awards XP (not persisted to Firestore!) and updates streak. Retry button calls `fetchTopic()` instead of reloading the passed topic. |
| **Streak & Retention** | Read via `useRetention` / `HomeScreen`; updated in `quiz.tsx` & `dailytopics.tsx` | `hooks/useRetention.ts`, `quiz.tsx`, `dailytopics.tsx`, `HomeScreen.tsx` | Firestore `users/{uid}/meta/retention` | **Functional** | Duplicated date-diff and streak-increment logic in 3 places (`quiz.tsx`, `dailytopics.tsx`, `HomeScreen.tsx`). `useRetention` hook exists but is lightly/unused across new Gen 2 flows; Gen 2 `practice-session` does **not** increment streak or `todayProgress`. |
| **Mastery Tracking** | `/(tabs)/progress`, `/concepts` | `progress.tsx`, `masteryEngine.ts`, `practiceRepository.ts` | Firestore `users/{uid}/mastery` | **Functional** | Clean state machine (`UNSEEN` → `IMPROVING` → `MASTERED` at 3 consecutive correct; any failure → `WEAK`). Does **not** ingest Gen 1 `quiz.tsx` attempts. |
| **AskAI** | `/(tabs)/askai` | `askai.tsx`, `utils/api/askaiV2.ts`, `components/AskAI/*` | `POST /ask-v2` (fallback `POST /ask`), Firestore `users/{uid}/messages` & `feedback` | **Partially Functional** | Hidden from tab bar. **Critical bug:** legacy `/ask` fallback persists `aiMessage` with `content: ""` to Firestore! V2 production route has empty retrieval context, so `quiz` mode always refuses. Typewriter `setInterval` has no unmount cleanup. |
| **Quick-Learn Notes (Gen 1)** | `/notes` | `app/notes.tsx`, `data/quickLearnNotes.json` | Local JSON (8 subjects, 164 topics, 236 notes) | **Functional** | Reachable from `topicDetail.tsx`. Dark pure-black styling differs from rest of app. |
| **Toolbox & Clinical Calculators** | `/(tabs)/toolbox`, `/toolbox/*` | `toolbox.tsx`, 10 sub-screens, `utils/calculators/*` | Pure deterministic TypeScript functions + static reference data | **Functional** | Best-isolated module in the repo. All 6 calculators (`iv_drip_rate`, `ml_per_hour`, `drops_per_min`, `temperature`, `weight`, `unit_conversion`) are deterministic with unit tests. All 4 references (`vital_signs`, `gcs`, `avpu`, `pain_scales`) are static. |
| **Feedback System** | Embedded in AskAI bubbles only | `app/(tabs)/askai.tsx` | Firestore `users/{uid}/feedback` | **Minimal / Embedded** | No standalone feedback screen or reporting flow. Only stores `{ messageId, type, createdAt }` per AskAI message. |
| **User Profile & Settings** | *None* | *None* | *None* | **Missing** | No profile screen, sign-out button, theme toggle, exam target selector, or account settings route exists in `app/`. |

---

## PHASE 4 — DATA ARCHITECTURE

### Data-Flow Diagram
```mermaid
flowchart LR
    subgraph LocalBundle["Bundled Static JSON"]
        K["data/knowledge/*.json (13 subj, 64 topics, 128 concepts, 236 mnemonics)"]
        PQ["data/practice/questions.json (227 items)"]
        PYQ["data/pyq/chunks/*.json (227 indexed items)"]
        QLN["data/quickLearnNotes.json (236 notes)"]
    end

    subgraph MemCache["Client In-Memory Cache"]
        PR["practiceRepository Maps (attempts, mistakes, mastery, latestSessionResult)"]
        PC["pyq chunkCache"]
    end

    subgraph Cloud["Cloud Firestore (users/{uid}/...)"]
        G2C["attempts / mistakes / mastery"]
        G1C["quizResults / topicProgress / mistakeBank"]
        Meta["meta/retention"]
        Chat["messages / feedback"]
    end

    subgraph AsyncS["AsyncStorage"]
        AuthP["Firebase Auth session token"]
    end

    K --> LearnUI["Gen 2 Learn Screens"]
    PQ --> PracticeUI["Gen 2 Practice Engine"]
    PracticeUI -->|"runTransaction"| G2C
    G2C -->|"loadUserProgress on auth"| PR
    PR --> PracticeUI
    PYQ --> PC --> QuizUI["Gen 1 Quiz & AskAI RAG"]
    QLN --> NotesUI["Gen 1 Notes"]
    QuizUI -->|"writeBatch"| G1C
    QuizUI -->|"setDoc merge"| Meta
    G1C -->|"getDocs limit 50"| Intel["IntelligenceContext"]
    AskAI["AskAI"] -->|"addDoc"| Chat
```

### Firestore Collections Discovered (`users/{uid}/...`)
| Collection / Doc | Written By | Read By | Schema Highlights |
|---|---|---|---|
| `attempts/{attemptId}` | `practiceRepository.recordAttempt` | *Never read back* | `userId`, `questionId`, `conceptId`, `topicId`, `mode`, `selectedOptionIndex`, `correctOptionIndex`, `isCorrect`, `timeSpentSeconds`, `attemptedAt` |
| `mastery/{conceptId}` | `practiceRepository.recordAttempt` | `practiceRepository.loadUserProgress` | `userId`, `conceptId`, `topicId`, `subjectId`, `state`, `totalAttempts`, `correctAttempts`, `consecutiveCorrect`, `easeFactor`, `intervalDays`, `lastAttemptAt`, `masteredAt`, `nextReviewAt` |
| `mistakes/{conceptId}` | `practiceRepository.recordAttempt` | `practiceRepository.loadUserProgress` | `id`, `userId`, `conceptId`, `topicId`, `questionId`, `failureCount`, `consecutiveCorrect`, `status` (`ACTIVE`/`IMPROVING`/`RESOLVED`), timestamps |
| `quizResults/{autoId}` | `app/quiz.tsx` | `IntelligenceContext` (desc, limit 50) | `topic`, `score`, `total`, `correctAnswers`, `totalQuestions`, `weakTopics`, `strongTopics`, `createdAt`, `lastAttemptAt` |
| `topicProgress/{safeTopicId}` | `app/quiz.tsx` | *Never read in app* | `status`, `lastScore`, `attempts`, `updatedAt` |
| `mistakeBank/{cyrb53Hash}` | `app/quiz.tsx` | `quiz.tsx?type=mistake`, `HomeScreen.tsx` (`getCountFromServer`) | Question fields + `sourceType`, `subject`, `topic`, `mastered`, `mistakeCount`, `lastFailedAt`, `createdAt`, `lastCorrectedAt` |
| `meta/retention` | `quiz.tsx`, `dailytopics.tsx` | `useRetention.ts`, `HomeScreen.tsx`, `quiz.tsx`, `dailytopics.tsx` | `dailyGoal`, `todayProgress`, `lastActiveDate`, `streak`, `completedToday` |
| `messages/{autoId}` | `app/(tabs)/askai.tsx` | `app/(tabs)/askai.tsx` | `id`, `role`, `content`, `mode`, optional V2 `apiVersion`/`citations`/`completionStatus`/`evidenceState`, `createdAt` |
| `feedback/{autoId}` | `app/(tabs)/askai.tsx` | *Never read in app* | `messageId`, `type`, `createdAt` |

### Key Data Integrity Risks & Gaps
1. **Duplicate sources of truth:** Two mistake collections (`mistakes` vs. `mistakeBank`) and two performance stores (`mastery` vs. `quizResults`). A user can resolve a concept in Practice while `HomeScreen` still counts it in `mistakeBank`.
2. **Data loss bug in AskAI legacy fallback:** `app/(tabs)/askai.tsx` lines 172–177 and 283–288 persist `aiMessage` with `content: ""` instead of `fullText`.
3. **Ephemeral/unpersisted data:** `PracticeSessionResult` is in-memory only; `DailyTopics` XP (`gainedXP`) is animated but never stored; `attempts` are written to Firestore but never queried for history/analytics.
4. **Hardcoded `timeSpentSeconds: 10`:** Gen 2 `practice-session.tsx` records a fake constant duration for every attempt.
5. **Client-side Firebase configuration:** `firebase.ts` embeds the Firebase client configuration object directly in source rather than injecting via environment variables. *(No secret values are reproduced in this report.)*
6. **Overwriting `createdAt` on merge:** `app/quiz.tsx` passes `createdAt: serverTimestamp()` with `{ merge: true }` when updating existing `mistakeBank` documents, which overwrites the original creation timestamp.
7. **Mocked / unverified data markers:** `backend/askai/mockRetrieval.ts` holds mock textbook/PYQ chunks marked `productionEligible: false`; `data/pyq/chunks/pharmacology.json` is excluded from `manifest.json`; `data/pyq/raw/` contains source `.one` and `.pdf` files committed in git.
8. **Unnecessary / redundant queries:** `HomeScreen.tsx` runs its own `getDoc(meta/retention)` instead of reusing `useRetention`, and `app/_layout.tsx` + `AuthContext` + `IntelligenceContext` each attach independent auth listeners.

---

## PHASE 5 — AI ARCHITECTURE

### Current Model, Provider & Endpoints
- **Provider & Model:** OpenAI SDK (`openai` `^6.33.0`), model **`gpt-4.1-mini`**, `temperature: 0.3`.
- **Execution boundary:** **Server-side** in `backend/server.js` (Express 5), authenticated via Firebase Admin `verifyIdToken`. OpenAI API key is read from `process.env.OPENAI_API_KEY`.
- **Two endpoints:**
  1. **`POST /ask` (Legacy):** Supports `summary`, `fullAnswer`, and `quiz` modes via free-form markdown system prompts (`max_tokens: 1500`). Sends `cleanMessages.slice(-6)` for conversation context. No structured output schema. Returns `{ answer: string }`.
  2. **`POST /ask-v2` (Structured Envelope):** Implemented in `backend/askai/askV2Handler.ts`. Enforces OpenAI `json_schema` strict structured output (`ResponseEnvelope`: `answer`, `citations`, optional 5-item `quiz` array, `isComplete`, `completionStatus`, `evidenceState`). Computes dynamic `max_tokens` budget from mode baseline + naive context token estimate + `150` safety buffer.

### RAG & Knowledge Retrieval Status
| Component | Actual Behavior |
|---|---|
| **Server-side `/ask-v2` retrieval** | **NOT WIRED.** `backend/server.js` calls `createAskV2Route(openai)` with no `getRetrievalContext` callback, so it defaults to `() => []`. As a result, `clinicalReference` and `quiz` modes **deterministically return `SAFETY_REFUSAL` in production**, while `summary` and `fullAnswer` receive an empty retrieval context block. |
| **Client-side legacy `/ask` retrieval** | `app/(tabs)/askai.tsx` runs `buildRetrievalContext()` using keyword substring matching (`searchPyq`) over local PYQ JSON chunks and appends up to 5 question strings directly into the user prompt. This is NOT passed to `/ask-v2`. |
| **Citation validation (`backend/askai/validation.ts`)** | Implemented and unit-tested. Checks proposed `chunkId` against retrieved context and requires `legalClearance === "CLEARED"` and `verificationStatus === "PUBLISHED"`. Effectively inert in production because retrieval context is empty. |
| **Mock retrieval (`backend/askai/mockRetrieval.ts`)** | Contains 2 hardcoded sample chunks with `MOCK_FIXTURE_META = { productionEligible: false }`. |
| **In-app `TeachMeView.tsx`** | **Simulated (no AI call).** Displays an `AI_GENERATED` badge and "Ask NurseAI Tutor" UI, but uses `setTimeout(..., 800)` to echo static `concept.content` / `quickRevision.definition`. |

### Error, Rate-Limit & Logging Gaps
- **No rate limiting** or per-user quota tracking on `/ask` or `/ask-v2`.
- **No retry/backoff** for OpenAI 429/5xx errors or Render cold-start timeouts.
- **No structured AI observability or evaluation logging** (prompts, token usage, latency, refusal rates, and citation drop rates are not logged to any telemetry store).
- **Silent fallback hides V2 failures:** `app/(tabs)/askai.tsx` has `ENABLE_V2_ROUTING = true`, catches any `/ask-v2` error with `console.log`, and silently falls back to legacy `/ask` (triggering the empty-`content` Firestore persistence bug noted in Phase 4).
- **Client-side validation gap:** `app/quiz.tsx` and `app/dailytopics.tsx` ask `/ask` for raw JSON arrays in prose and parse via brittle string slicing rather than using structured outputs.

---

## Summary of Priority Architectural Issues

| Severity | Issue | Location |
|---|---|---|
| **Critical** | Legacy `/ask` fallback saves `content: ""` to Firestore instead of `fullText` | `app/(tabs)/askai.tsx` (lines 172–177, 283–288) |
| **Critical** | Dual, disconnected learning/mistake/mastery ecosystems (`mistakes` vs. `mistakeBank`, `mastery` vs. `quizResults`) | `app/quiz.tsx`, `context/IntelligenceContext.tsx`, `data/practice/repository.ts` |
| **High** | `/ask-v2` retrieval seam is unwired (`() => []`), forcing `SAFETY_REFUSAL` on `quiz`/`clinicalReference` in production | `backend/server.js` (line 189), `backend/askai/askV2Handler.ts` |
| **High** | `TeachMeView` presents a simulated `setTimeout` template as an AI Tutor | `components/learn/TeachMeView.tsx` |
| **High** | No User Profile, Settings, or Sign-Out screen exists | `app/` |
| **Medium** | Hardcoded backend URL in AskAI bypasses `EXPO_PUBLIC_API_URL` | `app/(tabs)/askai.tsx`, `utils/api/askaiV2.ts` |
| **Medium** | Three independent `onAuthStateChanged` listeners; startup UI blocks on Firestore hydration | `app/_layout.tsx`, `context/AuthContext.tsx`, `context/IntelligenceContext.tsx` |
| **Medium** | Competing design systems (light-first tabs vs. dark Stitch Home vs. black Notes vs. dark Toolbox header) | `constants/*`, `app/(tabs)/_layout.tsx`, `components/Home/HomeScreen.tsx` |
| **Medium** | Missing `pharmacology.json` entry in `data/pyq/manifest.json`; hardcoded `timeSpentSeconds: 10` in practice attempts; `createdAt` overwritten on `mistakeBank` merge | `data/pyq/manifest.json`, `app/practice-session.tsx`, `app/quiz.tsx` |
| **Low** | Stray files (`backend/a.ts`, `backend/b.ts`), duplicated `askAI`/`askAIWithPrompt`, uncleaned typewriter `setInterval`, unpersisted DailyTopics XP | `backend/`, `app/(tabs)/askai.tsx`, `app/dailytopics.tsx` |

*No source files were modified during this audit.*
