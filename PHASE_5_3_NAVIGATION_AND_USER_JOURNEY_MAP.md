# NURSEAI — PHASE 5.3: NAVIGATION & USER JOURNEY MAP

**Project:** `E:\NursesAI` | **Date:** 2026-12-30 | **Mode:** Read-only

## 1. Current Navigation Graph

```mermaid
flowchart TD
    Auth["app/_layout.tsx (auth guard)"] -->|unauth| Login["/login"]
    Auth -->|auth: /(tabs)| Ambig{"initialRouteName='learn' vs hidden 'index'"}
    Login -->|"router.replace('/(tabs)')"| Ambig

    subgraph VisibleTabs["Visible Bottom Tabs (3)"]
        Learn["/(tabs)/learn"]
        Practice["/(tabs)/practice"]
        Toolbox["/(tabs)/toolbox"]
    end

    subgraph HiddenTabs["Hidden Tabs (href: null)"]
        Home["/(tabs)/index (HomeScreen)"]
        AskAI["/(tabs)/askai"]
        Progress["/(tabs)/progress"]
    end

    Learn --> Topics["/topics"] --> Concepts["/concepts"] --> Detail["/concept-detail"] --> PS["/practice-session"]
    Practice --> PS --> PR["/practice-results"]
    Practice --> MB["/mistake-bank"] --> MD["/mistake-detail"] --> PS
    Practice --> Progress
    Toolbox --> TB["/toolbox/* (10 screens)"]

    Learn & Practice & Toolbox -->|"AppHeader Home pill"| Home
    Home --> Profile["/profile"] --> Settings["/settings"]
    Home --> AskAI
    Home --> Daily["/dailytopics"]
    Home --> Quiz["/quiz (PYQ/AI)"]
    Home --> MB
    Home --> PS
    Home --> TB

    Orphan1["/topicDetail (0 incoming links)"] -.-> Orphan2["/notes (unreachable)"]
```

## 2. Key Navigation Findings
1. **Hidden primary features (`NAV-01`, High):** `AskAI`, `Daily Topics`, `Profile`, `Settings`, `Sign Out`, and `quiz.tsx` cannot be reached directly from `Learn`, `Practice`, or `Toolbox`. Users must discover the `Home` pill inside `AppHeader`.
2. **Orphaned screens (`NAV-02`, High):** `app/topicDetail.tsx` has 0 incoming links; `app/notes.tsx` is only linked from `topicDetail.tsx:152`.
3. **Ambiguous landing route (`NAV-03`, High):** `app/(tabs)/_layout.tsx:17` sets `initialRouteName="learn"` while hiding `index` (`href: null`), yet `app/_layout.tsx:48` and `app/login.tsx:62,83` navigate to `"/(tabs)"`.
4. **Duplicate action on results screen (`NAV-04`, Low):** In `app/practice-results.tsx:159-168`, both `"Practice Again"` and `"Return to Practice Hub"` run `router.replace("/(tabs)/practice")`.
5. **Minor path mismatch (`NAV-05`, Low):** `practice.tsx:253` pushes `"/progress"` while `profile.tsx:128` pushes `"/(tabs)/progress"`.
6. **Back-navigation inconsistency (`NAV-06`, Medium):** Six screens call unguarded `router.back()` (risking no-op on deep links), `mistake-bank.tsx:37` hardcodes `router.replace("/(tabs)/practice")`, and `progress.tsx` omits a back button.
7. **Accessibility note (`NAV-07`, Low):** `AskAIHeader.tsx:22,37` back button and mode pills lack `accessibilityRole="button"` / `accessibilityLabel`.
