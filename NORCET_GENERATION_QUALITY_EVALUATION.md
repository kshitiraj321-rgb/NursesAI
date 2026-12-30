# NORCET QUESTION GENERATION QUALITY EVALUATION

**Date:** 2026-12-30  
**Pipeline Executed:** `generateOriginalNorcetQuestions` (`backend/norcet/generationPipeline.ts`) + `validateGeneratedQuestion` (`backend/norcet/questionGenerator.ts`)  
**Existing Bank Checked Against:** All **227** real records in `data/practice/questions.json` (read-only; zero files modified)  
**Model:** `gpt-4.1-mini` (`promptVersion: "norcet-gen-v1"`, `temperature: 0.4`, strict JSON schema)  
**Evidence Input:** Synthetic in-memory fixture `TEST_FIXTURE_WHO_HH_01` *(NOT production approved)*  
**Overall Verdict:** **`VERIFIED WITH CONDITIONS`** (generation & duplicate rejection work; 1 schema-enforcement defect found; human clinical review still required)

---

## 1. Execution Results

### A. Live OpenAI Generation Run (`count: 2`)
- **Existing questions checked:** `227`
- **Accepted into review queue (`REVIEW_REQUIRED`):** `2`
- **Rejected by automated validator:** `0`
- **Live PYQ bank modified:** **No** (strictly in-memory evaluation)

| # | Generated ID | Concept | Max Jaccard Sim vs 227 Qs | Origin | Status | Published | `incorrectOptionExplanations` len |
|---|---|---|---|---|---|---|---|
| 1 | `gen_c_hand_hygiene_1798652737635_0` | `c_hand_hygiene` | `0.1707` | `AI_GENERATED` | `REVIEW_REQUIRED` | `false` | **`3` (expected `4`)** |
| 2 | `gen_c_hand_hygiene_1798652737645_1` | `c_hand_hygiene` | `0.2667` | `AI_GENERATED` | `REVIEW_REQUIRED` | `false` | **`3` (expected `4`)** |

### B. Controlled Duplicate Rejection Test (Mock Client)
- Passed an exact copy of `data/practice/questions.json[0]` alongside 1 original scenario against all `227` real items:
  - Original item: **Accepted** (`maxDuplicateSimilarity: 0.2286`, `REVIEW_REQUIRED`, `published: false`).
  - Exact duplicate: **Rejected** (`maxDuplicateSimilarity: 1.00`, error: `"Near-duplicate detected (similarity=1.00 >= 0.78)"`).

---

## 2. Qualitative Review of Live Generated Questions

### Item 1
- **Stem:** *"A nurse is about to administer medication to a patient and notices that her hands are visibly clean but she has just finished touching the patient's bed linens. What is the most appropriate hand hygiene method to use before administering the medication?"*
- **Correct Option (index 0):** *"Use an alcohol-based hand rub for 20 to 30 seconds"*
- **Assessment:**
  - **Originality:** High (Jaccard `0.1707` vs 227 Qs).
  - **Groundedness:** Directly traces to `TEST_FIXTURE_WHO_HH_01`.
  - **Difficulty / Cognitive Level:** Matches `MODERATE` / `APPLICATION–CLINICAL_REASONING` scenario style.
  - **Single-Best-Answer & Distractors:** Clear single best answer. Distractor *"Skip hand hygiene since hands are not visibly soiled"* is somewhat weak/obvious for NORCET level; human item writer could strengthen distractors.
  - **Defect:** `incorrectOptionExplanations` has only **3** entries (for the 3 incorrect options, omitting the correct option), even though the prompt asks for length 4.

### Item 2
- **Stem:** *"A healthcare worker has just finished caring for a patient infected with Clostridioides difficile. What is the recommended hand hygiene practice in this situation?"*
- **Correct Option (index 1):** *"Wash hands with soap and running water for 40 to 60 seconds"*
- **Assessment:**
  - **Originality:** High (Jaccard `0.2667` vs 227 Qs).
  - **Groundedness:** Directly traces to `TEST_FIXTURE_WHO_HH_01`.
  - **Difficulty / Cognitive Level:** Appropriate `MODERATE` clinical scenario; classic high-yield NORCET infection-control pearl.
  - **Distractors:** Strong distractor *"Use an alcohol-based hand rub followed by washing hands with soap and water"* tests unnecessary redundancy cleanly.
  - **Defect:** Same `incorrectOptionExplanations` length `3` vs requested `4`.

---

## 3. Automated Validator & Schema Defect Found

- In `backend/norcet/generationPipeline.ts`, the system prompt says `incorrectOptionExplanations (length 4)`, but the strict JSON schema omits `minItems: 4, maxItems: 4`, and `validateGeneratedQuestion()` in `backend/norcet/questionGenerator.ts` does not validate `incorrectOptionExplanations` length.
- **Impact:** Callers expecting a 1:1 index alignment with `options` (0..3) would see misaligned explanations for the options after `correctOptionIndex`.
- **Recommended fix (deferred, no architecture rewrite in this validation task):** Align prompt, JSON schema (`minItems`/`maxItems`), and UI contract on either 3 distractor-only explanations (with explicit indices) or 4 option-aligned explanations enforced by `validateGeneratedQuestion()`.

---

## 4. Governance Compliance

- Every generated item carries `origin: "AI_GENERATED"`, `meta.verificationStatus: "REVIEW_REQUIRED"`, `meta.published: false`, `modelVersion`, `promptVersion`, and `sourceReferences`.
- Zero items were inserted into `data/practice/questions.json` or `data/pyq/chunks/*.json`.
- Clinical correctness is **not** self-certified by this report; qualified nursing educator review is mandatory before publication.
