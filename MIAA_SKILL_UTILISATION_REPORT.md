# MIAA — SKILL UTILISATION REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-31

| Capability / Skill | Status | Used? | Contribution / Alternative |
|---|---|---|---|
| `invoke_subagent` (`research` — Independent QA Auditor) | Available | YES (`d17f09f9-...`, `b426eeb9-...`) | Independent M3 audit & re-audit; caught 3 HIGH, 3 MEDIUM, 1 LOW defects |
| `run_command` (PowerShell, Git, Jest, `tsc`, ESLint) | Available | YES | Repository inspection, validation gates (21/21 suites, 290/290 tests, 0 TS/ESLint), safe commits & pushes |
| `read_file` / `write_file` / `edit_file` | Available | YES | Implementation of M3, M4, M5, M8, M9 modules, tests, and full report package |
| `update_steps` / `update_focus` | Available | YES | Live structured progress tracking |
| `swarm` | Not invoked by user | NO | Not started unprompted (per tool policy); used `invoke_subagent` for independent QA |
| Standalone `Critique` skill | Not installed | NO | Used independent QA subagents + diff/code review as honest alternative |
| `compose-preview` | Not applicable | NO | React Native / Expo app (no Jetpack Compose components) |
| `android-cli` / `android-device-hub` | Device absent | NO | Physical Android validation marked `NOT VERIFIED` |
| `pubmed-database` | Available | Prior M2 | Existing 6 genuine PubMed abstracts / 26 `REVIEW_REQUIRED` chunks preserved |
