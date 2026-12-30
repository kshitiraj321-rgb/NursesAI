/**
 * Governed NORCET Question Validation, Near-Duplicate Detection &
 * Deterministic Calculation Verification Engine (Workstreams E & F).
 *
 * Generated questions ALWAYS remain `REVIEW_REQUIRED` and `origin: "AI_GENERATED"`
 * in a separate review queue — NEVER auto-published or mixed into PYQ stats.
 */

export type CognitiveLevel =
  | "RECALL"
  | "UNDERSTANDING"
  | "APPLICATION"
  | "ANALYSIS"
  | "CLINICAL_REASONING";

export type QuestionFormat =
  | "DIRECT_FACTUAL"
  | "CONCEPTUAL"
  | "CLINICAL_SCENARIO"
  | "PRIORITY_SETTING"
  | "CALCULATION"
  | "ASSERTION_REASON"
  | "NEGATIVE_STEM";

export interface DistractorExplanation {
  optionIndex: number;
  explanation: string;
}

export interface GeneratedQuestionCandidate {
  id: string;
  origin: "AI_GENERATED";
  questionText: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  /**
   * Explicit distractor explanations for the 3 INCORRECT options only.
   * Each entry must carry a unique `optionIndex` in 0..3 that is !== `correctOptionIndex`.
   */
  incorrectOptionExplanations: DistractorExplanation[];
  subjectId: string;
  topicId: string;
  conceptId: string;
  difficulty: "EASY" | "MODERATE" | "HARD";
  cognitiveLevel: CognitiveLevel;
  questionFormat: QuestionFormat;
  sourceReferences: { sourceId: string; chunkId: string; title: string }[];
  modelVersion: string;
  promptVersion: string;
  // Deterministic check metadata for calculation questions
  expectedNumericAnswer?: number;
  numericTolerance?: number;
  meta: {
    verificationStatus: "REVIEW_REQUIRED";
    published: false;
  };
}

export interface QuestionValidationResult {
  valid: boolean;
  errors: string[];
  maxDuplicateSimilarity: number;
}

function tokenSet(text: string): Set<string> {
  return new Set(
    String(text || "")
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 2)
  );
}

/**
 * Jaccard similarity in [0, 1] used to detect duplicate and near-duplicate
 * questions against existing PYQ and Gen 2 practice banks.
 */
export function computeJaccardSimilarity(a: string, b: string): number {
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (setA.size === 0 && setB.size === 0) return 0;
  let intersection = 0;
  for (const tok of setA) {
    if (setB.has(tok)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function validateGeneratedQuestion(
  candidate: GeneratedQuestionCandidate,
  existingQuestionTexts: string[],
  options: { duplicateThreshold?: number } = {}
): QuestionValidationResult {
  const errors: string[] = [];
  const threshold = options.duplicateThreshold ?? 0.78;

  if (!candidate.id?.trim()) errors.push("Missing stable question id");
  if (!candidate.questionText || candidate.questionText.trim().length < 15) {
    errors.push("Question text is missing or too short (<15 chars)");
  }
  if (!Array.isArray(candidate.options) || candidate.options.length !== 4) {
    errors.push("Question must have exactly 4 options");
  } else {
    const trimmed = candidate.options.map((o) => String(o || "").trim());
    if (trimmed.some((o) => !o)) {
      errors.push("One or more options are blank");
    }
    const uniqueOpts = new Set(trimmed.map((o) => o.toLowerCase()));
    if (uniqueOpts.size !== 4) {
      errors.push("Duplicate options detected");
    }
  }

  if (
    !Number.isInteger(candidate.correctOptionIndex) ||
    candidate.correctOptionIndex < 0 ||
    candidate.correctOptionIndex > 3
  ) {
    errors.push("correctOptionIndex must be an integer between 0 and 3");
  }

  if (!candidate.explanation || candidate.explanation.trim().length < 25) {
    errors.push("Explanation is missing or insufficient (<25 chars)");
  }

  // Strictly validate 3 distractor-only explanations mapped by explicit optionIndex
  if (
    !Array.isArray(candidate.incorrectOptionExplanations) ||
    candidate.incorrectOptionExplanations.length !== 3
  ) {
    errors.push(
      "incorrectOptionExplanations must contain exactly 3 distractor explanations with optionIndex"
    );
  } else if (
    Number.isInteger(candidate.correctOptionIndex) &&
    candidate.correctOptionIndex >= 0 &&
    candidate.correctOptionIndex <= 3
  ) {
    const seen = new Set<number>();
    for (const entry of candidate.incorrectOptionExplanations) {
      if (
        !entry ||
        typeof entry !== "object" ||
        !Number.isInteger(entry.optionIndex) ||
        entry.optionIndex < 0 ||
        entry.optionIndex > 3
      ) {
        errors.push("Each incorrectOptionExplanations entry must have an integer optionIndex in 0..3");
        continue;
      }
      if (entry.optionIndex === candidate.correctOptionIndex) {
        errors.push(
          `incorrectOptionExplanations must not include correctOptionIndex (${candidate.correctOptionIndex})`
        );
      }
      if (seen.has(entry.optionIndex)) {
        errors.push(`Duplicate distractor optionIndex detected (${entry.optionIndex})`);
      }
      seen.add(entry.optionIndex);
      if (typeof entry.explanation !== "string" || entry.explanation.trim().length < 10) {
        errors.push(
          `Distractor explanation for optionIndex ${entry.optionIndex} is missing or too short (<10 chars)`
        );
      }
    }
    for (let idx = 0; idx < 4; idx++) {
      if (idx !== candidate.correctOptionIndex && !seen.has(idx)) {
        errors.push(`Missing distractor explanation for incorrect optionIndex ${idx}`);
      }
    }
  }

  if (!candidate.conceptId?.trim() || !candidate.topicId?.trim() || !candidate.subjectId?.trim()) {
    errors.push("Missing canonical subjectId, topicId, or conceptId");
  }

  if (!Array.isArray(candidate.sourceReferences) || candidate.sourceReferences.length === 0) {
    errors.push("Missing traceable sourceReferences");
  }

  if (candidate.meta?.verificationStatus !== "REVIEW_REQUIRED" || candidate.meta?.published !== false) {
    errors.push("Generated questions must remain REVIEW_REQUIRED and unpublished until human review");
  }

  // Deterministic numeric verification for calculation items
  if (
    candidate.questionFormat === "CALCULATION" &&
    candidate.expectedNumericAnswer !== undefined &&
    Array.isArray(candidate.options) &&
    candidate.options[candidate.correctOptionIndex] !== undefined
  ) {
    const tolerance = candidate.numericTolerance ?? 0.5;
    const match = candidate.options[candidate.correctOptionIndex].match(/-?\d+(\.\d+)?/);
    if (!match) {
      errors.push("Calculation answer option does not contain a numeric value");
    } else {
      const actual = Number(match[0]);
      if (Math.abs(actual - candidate.expectedNumericAnswer) > tolerance) {
        errors.push(
          `Calculation mismatch: option=${actual}, expected=${candidate.expectedNumericAnswer} (±${tolerance})`
        );
      }
    }
  }

  let maxDuplicateSimilarity = 0;
  for (const existing of existingQuestionTexts) {
    const sim = computeJaccardSimilarity(candidate.questionText, existing);
    if (sim > maxDuplicateSimilarity) maxDuplicateSimilarity = sim;
  }

  if (maxDuplicateSimilarity >= threshold) {
    errors.push(
      `Near-duplicate detected (similarity=${maxDuplicateSimilarity.toFixed(2)} >= ${threshold})`
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    maxDuplicateSimilarity,
  };
}
