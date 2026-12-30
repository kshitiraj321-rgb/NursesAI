# NORCET QUESTION PATTERN ANALYSIS (REAL DATASET AUDIT)

**Project:** `E:\NursesAI` | **Date:** 2026-12-30  
**Source:** Live Node.js audit of `data/pyq/manifest.json` (`227` PYQs) and `data/practice/questions.json` (`227` items).

## Key Discovery
Both `data/pyq/chunks/*.json` and `data/practice/questions.json` currently contain **identical counts across every dimension** — confirming Gen 2 `questions.json` is a 1:1 concept-mapped copy of the 227 PYQ records, **not** an independent bank of original practice questions.

## Exact Distribution (`227` items each)
- **By Subject:** Medical-Surgical Nursing **113** (49.8%) · Fundamentals **63** (27.8%) · OBG **26** (11.5%) · Pediatric **14** (6.2%) · Psychiatric **5** (2.2%) · Community Health **3** (1.3%) · General Aptitude **3** (1.3%) · **Pharmacology: 0 safe** (9 quarantined)
- **By Pattern:** Direct factual **166** (73.1%) · Conceptual **22** (9.7%) · Priority-setting **15** (6.6%) · Negative-stem **11** (4.8%) · Calculation **9** (4.0%) · Clinical scenario **3** (1.3%) · Assertion-reason **1** (0.4%)
- **By Year (PYQ):** 2020 (**69**) · 2021 (**58**) · 2022 (**9**) · 2023 (**51**) · 2024 (**5**) · 2025 (**34**) · 2026 (**1**)
- **Quality:** 100% have **4 options**, 100% valid answer keys, **1 exact normalized duplicate**, explanation length `min: 185`, `median: 351`, `max: 671` chars (`0` empty).
- **Practice Mode Gap:** `MCQ: 214`, `CASE_RECOGNITION: 13`, **`CONCEPT_CHECK: 0`**, **`MNEMONIC_RECALL: 0`**.
