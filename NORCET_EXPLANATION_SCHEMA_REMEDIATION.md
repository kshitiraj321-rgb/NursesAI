# NORCET EXPLANATION SCHEMA REMEDIATION

**Date:** 2026-12-30  
**Priority:** P1  
**Overall Verdict:** **`VERIFIED`** *(contract, JSON schema, validator, TS types, unit tests, and live `gpt-4.1-mini` generation all aligned and passing)*

---

## 1. Contract Decision

**Selected contract:** **3 distractor-only explanations with explicit `optionIndex` mapping**:

```ts
export interface DistractorExplanation {
  optionIndex: number; // integer 0..3, strictly !== correctOptionIndex, unique
  explanation: string; // min 10 chars
}
```

**Why:** The correct option's rationale already lives in `explanation`. Using 3 explicit `{ optionIndex, explanation }` objects matches how LLMs naturally separate distractors, eliminates redundant duplication, and makes option alignment mathematically unambiguous for reviewers and UI consumers.

---

## 2. Exact Changes

- **[questionGenerator.ts](file:///E:/NursesAI/backend/norcet/questionGenerator.ts):**
  - Added `DistractorExplanation` interface and made `incorrectOptionExplanations: DistractorExplanation[]` required.
  - Updated `validateGeneratedQuestion()` to reject wrong length (`!== 3`), invalid/out-of-range `optionIndex`, inclusion of `correctOptionIndex`, duplicate `optionIndex`, missing incorrect index, or short/blank explanation (`< 10` chars).
- **[generationPipeline.ts](file:///E:/NursesAI/backend/norcet/generationPipeline.ts):**
  - Updated system prompt, strict OpenAI JSON schema (`minItems: 3`, `maxItems: 3`, `{ optionIndex, explanation }` with `additionalProperties: false`), and parsed TypeScript type.
- **Test fixtures updated:** [master-rag-norcet.test.ts](file:///E:/NursesAI/__tests__/master-rag-norcet.test.ts), [rag-norcet-e2e-integration.test.ts](file:///E:/NursesAI/__tests__/rag-norcet-e2e-integration.test.ts).
- **New regression tests:** [rag-remediation-hardening.test.ts](file:///E:/NursesAI/__tests__/rag-remediation-hardening.test.ts).

---

## 3. Verification Evidence

- **Unit Tests (`PASS`):** Valid 3-distractor item accepted; length 4, `correctOptionIndex` inclusion, and malformed entries rejected.
- **Live OpenAI Generation (`gpt-4.1-mini`, `count: 1`, synthetic fixture, checked vs 227 real Qs):**
  - Accepted: `1`, Rejected: `0` (`valid: true`, `errors: []`).
  - `correctOptionIndex: 0`.
  - `incorrectOptionExplanations`: exact 3 entries with `optionIndex` `1`, `2`, `3`.
  - `maxDuplicateSimilarity: 0.3448`.
  - Strictly `origin: "AI_GENERATED"`, `meta.verificationStatus: "REVIEW_REQUIRED"`, `meta.published: false`.
