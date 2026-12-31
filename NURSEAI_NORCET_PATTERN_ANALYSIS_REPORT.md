# NURSEAI — NORCET PATTERN ANALYSIS REPORT

**Date:** 2026-12-31 | **Dataset:** `data/practice/questions.json` (`227` items, read-only)  
**SHA-256 Hash:** `ac985d8a6f525199d89e8bcc8255b52dad5b4c9b3212ea78235e457e281b4381`  
**Profile Output:** [NURSEAI_PATTERN_DATASET_PROFILE.json](file:///E:/NursesAI/NURSEAI_PATTERN_DATASET_PROFILE.json)

---

## 1. Totals & Integrity
- **Input / Valid / Invalid:** `227` / `227` / `0`
- **Unique normalized stems:** `226` (`1` exact duplicate)
- **Subjects / Topics / Concepts / Sources:** `7` / `82` / `89` / `8`
- **Verification status (explicit):** `REVIEW_REQUIRED: 227` (100%)

## 2. Explicit Distributions
- **Subject:** Med-Surg `113` (49.8%) · Fundamentals `63` (27.8%) · OBG `26` (11.5%) · Pediatric `14` (6.2%) · Psychiatric `5` (2.2%) · Community Health `3` (1.3%) · General Aptitude `3` (1.3%)
- **Mode:** `MCQ: 214`, `CASE_RECOGNITION: 13` (`CONCEPT_CHECK: 0`, `MNEMONIC_RECALL: 0`)
- **Option Count:** 100% have `4` options
- **Correct Option Distribution (Key Bias Detected):** `A (0): 79` (34.8%) · `B (1): 67` (29.5%) · `C (2): 59` (26.0%) · `D (3): 22` (9.7%)

## 3. Deterministically Derived Distributions
- **Question Format:** `DIRECT_FACTUAL: 158` · `CONCEPTUAL: 27` · `CLINICAL_SCENARIO: 18` · `PRIORITY_SETTING: 15` · `CALCULATION: 5` · `NEGATIVE_STEM: 2` · `ASSERTION_REASON: 2`
- **Cognitive Demand:** `RECALL: 158` · `CLINICAL_REASONING: 33` · `UNDERSTANDING: 29` · `APPLICATION: 5` · `ANALYSIS: 2`
- **Difficulty Indicator (heuristic, NOT official):** `LOW: 49` · `MODERATE: 163` · `HIGH: 15`
- **Distractor Length Cue:** Average option length `2.7` words; correct option is **uniquely longest in `74/227` (32.6%)** items (above uniform 25% expectation).
- **Explanation Structure:** `min: 185`, `median: 351`, `max: 671` chars; `227/227` include option breakdowns and memory tricks.

## 4. Provenance Separation & Limitations
- **Explicit:** `id`, `subjectId`, `topicId`, `conceptId`, `mode`, `options.length`, `correctOptionIndex`, `explanation.length`, `meta.verificationStatus`, `meta.source`.
- **Derived (rule-based heuristics):** format, clinical scenario flag, cognitive demand, difficulty indicator, word/length stats, stem hash.
- **Inferred (AI):** **None** (`[]`).
- **Unknown:** official difficulty labels, exam year inside Gen 2 `questions.json`, official NORCET blueprint weights, empirical student pass rate, predictive accuracy.
