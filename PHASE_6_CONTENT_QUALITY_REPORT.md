# NURSEAI — PHASE 6: LEARNING CONTENT & KNOWLEDGE QUALITY REPORT

**Project:** `E:\NursesAI` | **Date:** 2026-12-30  
**Data Source:** Real Node.js audit executed directly against bundled JSON files (zero invented metrics or citations).

## 1. Exact Content Inventory & Verification Status

| Collection | Total | Status Breakdown | Missing `source` | Missing `reviewedBy` | Missing `lastReviewedAt` |
|---|---|---|---|---|---|
| `subjects.json` | **13** | `PUBLISHED`: 13 | — | — | — |
| `topics.json` | **64** | `REVIEW_REQUIRED`: 64 | 0 | **64** | 0 |
| `concepts.json` | **128** | `REVIEW_REQUIRED`: 128 | 0 | **128** | 0 |
| `mnemonics.json` | **236** | `REVIEW_REQUIRED`: 236 | — | — | — |
| `questions.json` (Gen 2) | **227** | `REVIEW_REQUIRED`: 227 | 0 | **227** | 0 |
| `quickLearnNotes.json` (Gen 1) | **236** (8 subj, 164 topics) | `legacy`: **227** (96.2%), `curated`: **9** (3.8%) | — | — | — |
| `data/pyq/` (Gen 1) | **227** indexed (`manifest.json`) | Safe across 7 chunks; **9 Pharmacology quarantined (0 safe)** | — | — | — |

## 2. Critical Content Gaps Discovered
1. **Zero human-reviewed clinical items (`reviewedBy` missing on 128/128 concepts and 227/227 questions):** Nothing may be promoted to `HUMAN_VERIFIED` or `PUBLISHED` without qualified nursing review (**approval gate**).
2. **Practice mode imbalance:** `MCQ: 214`, `CASE_RECOGNITION: 13`, **`CONCEPT_CHECK: 0`**, **`MNEMONIC_RECALL: 0`**. Launching **"1-Min Drill" (`CONCEPT_CHECK`)** from `HomeScreen` or **`Mnemonic Acronym Recall`** from `Practice` currently shows `"No Questions Available"`.
3. **Subject coverage gap:** Only **7 of 13 subjects** have Gen 2 practice questions (**6 subjects have 0**).
4. **Strengths verified:** `0` duplicate concept IDs, `0` duplicate practice question texts, `0` missing explanations, `0` topics missing `quickRevision` or `fullAnswer`.

## 3. Legacy Notes & PYQ Disposition Recommendation (ADR-004)
- **Legacy Quick-Learn Notes (`quickLearnNotes.json`, 236 notes):** **PRESERVE & GRADUALLY CURATE.** 96.2% are uncurated legacy notes; keep intact in repo, do **not** delete or bulk-promote. Prioritize converting high-yield NORCET topics into reviewed Gen 2 concepts.
- **Legacy PYQ (`data/pyq/`, 227 indexed):** **PRESERVE AS SEPARATE EXAM-PRACTICE MODE.** Distinct value as real exam-style recall; keep separate from RAG and canonical Gen 2 mastery. Repair or replace the 9 quarantined Pharmacology records in Phase 6.1 after human clinical review.
