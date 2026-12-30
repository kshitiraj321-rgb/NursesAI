# NURSEAI — ARCHITECTURE DECISION RECORDS (ADRs)

**Project:** `E:\NursesAI` | **Date:** 2026-12-30

---

## ADR-001: Primary Landing Screen — `Home`
- **Status:** Accepted (Frozen by Product Owner)
- **Decision:** `/(tabs)/index` (`HomeScreen`) is the primary landing screen and central dashboard (`initialRouteName="index"`), visible in the primary bottom tab bar alongside `Learn`, `Practice`, and `Toolbox`.
- **Consequence:** Eliminates the `initialRouteName="learn"` vs. hidden `index` ambiguity (`NAV-03`) and makes `AskAI`, `Daily Topics`, `Profile`, and `Settings` directly discoverable from Home and shared headers (`NAV-01`).

## ADR-002: Primary Visual Theme — Dark Clinical Obsidian & Mint/Teal
- **Status:** Accepted (Frozen by Product Owner)
- **Decision:** NurseAI adopts a unified **dark theme** (obsidian/navy surfaces `#09141E` / `#121D27` / `#16212B` / `#202B36`, mint/teal primary `#4EDEA3` / `#10B981`, slate-light text `#D8E4F2` / `#BBCABF`, error `#FFB4AB` / `#93000A`).
- **Consequence:** All 667 usages of undefined Tailwind tokens (`border-border-subtle`, `text-navy`, `bg-surface`, `clinical-pine`, `warm-bg`, etc.) must be mapped explicitly in `tailwind.config.js` to dark-theme semantic values and verified on Android runtime (`UX-01`, `UX-02`).

## ADR-003: Canonical Readiness Metrics — Gen 2 Only
- **Status:** Accepted (Frozen by Product Owner)
- **Decision:** Primary readiness/progress metrics (`Attempts`, `Accuracy`, `Mastered`, `Improving`, `Active Mistakes`) come exclusively from Gen 2 `practiceRepository` (`mastery` / `mistakes` / `attempts`). Gen 1 `quizResults` session counts must never be labeled `"Questions Attempted"` or blended with Gen 2 metrics.
- **Consequence:** Resolves `DATA-01`. Legacy `quizResults` remain preserved and may be displayed only in a clearly labeled **"Legacy PYQ Quiz History"** view.

## ADR-004: Legacy Notes & PYQ Disposition — Preserve & Evaluate First
- **Status:** Accepted (Frozen by Product Owner)
- **Decision:** Keep `app/notes.tsx`, `data/quickLearnNotes.json` (236 notes), `app/quiz.tsx`, and `data/pyq/*` intact with zero deletions or forced migrations. Evaluate quality, accuracy, syllabus fit, duplication, and migration feasibility in **Phase 6** before deciding their final destination.
- **Consequence:** No historical student data or educational assets are lost prematurely.

## ADR-005: Strict Isolation of Deterministic Tools, RAG, and Test Fixtures
- **Status:** Accepted
- **Decision:** Clinical calculators (`utils/calculators/*`) and deterministic PYQ workflows stay independent of RAG/LLMs. Production handlers (e.g., `backend/askai/askV2Handler.ts`) must **not** import from test-only fixture modules (`mockRetrieval.ts`). Clinical status `HUMAN_VERIFIED` / `PUBLISHED` requires qualified human review only.
