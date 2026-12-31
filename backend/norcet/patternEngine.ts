/**
 * NORCET Pattern Intelligence Engine (Milestone 1)
 *
 * Strictly independent of Nursing Knowledge RAG and AskAI.
 * Responsibility: analyze HOW existing NORCET/PYQ questions are constructed
 * using deterministic, reproducible rules, and emit a versioned pattern
 * profile + generation brief contract. Never supplies clinical facts and
 * never mutates source question records.
 */
import * as crypto from "crypto";

export const PATTERN_ENGINE_VERSION = "1.0.0" as const;

export type DerivedQuestionFormat =
  | "DIRECT_FACTUAL"
  | "CONCEPTUAL"
  | "CLINICAL_SCENARIO"
  | "PRIORITY_SETTING"
  | "CALCULATION"
  | "ASSERTION_REASON"
  | "NEGATIVE_STEM";

export type DerivedCognitiveDemand =
  | "RECALL"
  | "UNDERSTANDING"
  | "APPLICATION"
  | "ANALYSIS"
  | "CLINICAL_REASONING";

export type DifficultyIndicator = "LOW" | "MODERATE" | "HIGH" | "UNKNOWN";

export interface SourceQuestionInput {
  id?: unknown;
  conceptId?: unknown;
  topicId?: unknown;
  subjectId?: unknown;
  mode?: unknown;
  questionText?: unknown;
  options?: unknown;
  correctOptionIndex?: unknown;
  explanation?: unknown;
  meta?: {
    verificationStatus?: unknown;
    source?: unknown;
    version?: unknown;
    lastReviewedAt?: unknown;
  };
}

export interface ValidatedQuestionRecord {
  id: string;
  conceptId: string;
  topicId: string;
  subjectId: string;
  mode: string;
  questionText: string;
  options: string[];
  correctOptionIndex: number;
  explanation: string;
  verificationStatus: string;
  source: string;
}

export interface QuestionFeatureRecord {
  id: string;
  explicit: {
    subjectId: string;
    topicId: string;
    conceptId: string;
    mode: string;
    optionCount: number;
    correctOptionIndex: number;
    explanationLength: number;
    verificationStatus: string;
    source: string;
  };
  derived: {
    format: DerivedQuestionFormat;
    isClinicalScenario: boolean;
    cognitiveDemand: DerivedCognitiveDemand;
    difficultyIndicator: DifficultyIndicator;
    stemWordCount: number;
    optionAvgWordCount: number;
    correctOptionIsLongest: boolean;
    explanationHasOptionBreakdown: boolean;
    explanationHasMemoryTrick: boolean;
    normalizedStemHash: string;
  };
}

export interface SubjectPatternProfile {
  subjectId: string;
  questionCount: number;
  sharePercent: number;
  topicCount: number;
  conceptCount: number;
  formatDistribution: Record<string, number>;
  cognitiveDistribution: Record<string, number>;
  modeDistribution: Record<string, number>;
  correctOptionDistribution: Record<string, number>;
  avgStemWords: number;
  avgExplanationChars: number;
}

export interface TopicPatternProfile {
  topicId: string;
  subjectId: string;
  questionCount: number;
  conceptCount: number;
  formatDistribution: Record<string, number>;
  dominantFormat: DerivedQuestionFormat;
}

export interface NorcetPatternProfile {
  schemaVersion: "1.0.0";
  engineVersion: typeof PATTERN_ENGINE_VERSION;
  datasetHashSha256: string;
  analyzedAt: string;
  totals: {
    inputRecords: number;
    validRecords: number;
    invalidRecords: number;
    uniqueNormalizedStems: number;
    exactDuplicateStems: number;
    uniqueSubjects: number;
    uniqueTopics: number;
    uniqueConcepts: number;
    uniqueSources: number;
  };
  invalidRecordSummaries: { index: number; id?: string; reasons: string[] }[];
  dataProvenance: {
    explicitFields: string[];
    derivedFields: string[];
    inferredFields: string[];
    unknownFields: string[];
  };
  distributions: {
    bySubject: Record<string, number>;
    byMode: Record<string, number>;
    byFormat: Record<string, number>;
    byCognitiveDemand: Record<string, number>;
    byDifficultyIndicator: Record<string, number>;
    byOptionCount: Record<string, number>;
    byCorrectOptionIndex: Record<string, number>;
    byVerificationStatus: Record<string, number>;
  };
  distractorAnalysis: {
    avgOptionWordCount: number;
    correctOptionIsLongestCount: number;
    correctOptionIsLongestPercent: number;
    optionLengthVarianceItems: number;
  };
  explanationAnalysis: {
    minChars: number;
    medianChars: number;
    maxChars: number;
    withOptionBreakdownCount: number;
    withMemoryTrickCount: number;
  };
  subjectProfiles: SubjectPatternProfile[];
  topicProfiles: TopicPatternProfile[];
  recurringStructures: {
    format: DerivedQuestionFormat;
    count: number;
    sharePercent: number;
    constructionGuidance: string;
  }[];
}

/**
 * Clean contract consumed by the existing NORCET Question Generator.
 * Describes HOW to structure a question — NEVER supplies clinical facts.
 */
export interface PatternGenerationBrief {
  patternProfileVersion: string;
  datasetHashSha256: string;
  targetSubjectId: string;
  targetTopicId: string;
  targetConceptId: string;
  questionFormat: DerivedQuestionFormat;
  difficultyTarget: "EASY" | "MODERATE" | "HARD";
  cognitiveDemand: DerivedCognitiveDemand;
  clinicalScenarioPattern: string;
  distractorConstructionGuidance: string[];
  provenanceNote: "STRUCTURAL_GUIDANCE_ONLY_NO_CLINICAL_FACTS";
}

function sha256(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function normalizeStem(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wordCount(text: string): number {
  const cleaned = text.trim();
  if (!cleaned) return 0;
  return cleaned.split(/\s+/).length;
}

function inc(map: Record<string, number>, key: string): void {
  map[key] = (map[key] ?? 0) + 1;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid];
}

export function validateSourceQuestion(
  raw: SourceQuestionInput,
  index: number
): { valid: true; record: ValidatedQuestionRecord } | { valid: false; index: number; id?: string; reasons: string[] } {
  const reasons: string[] = [];
  if (!raw || typeof raw !== "object") {
    return { valid: false, index, reasons: ["Record is not an object"] };
  }

  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : "";
  if (!id) reasons.push("Missing id");

  const questionText =
    typeof raw.questionText === "string" && raw.questionText.trim()
      ? raw.questionText.trim()
      : "";
  if (!questionText) reasons.push("Missing questionText");

  const options = Array.isArray(raw.options)
    ? raw.options.filter((o): o is string => typeof o === "string" && o.trim().length > 0)
    : [];
  if (options.length < 2) reasons.push("Fewer than 2 valid options");

  const correctOptionIndex =
    typeof raw.correctOptionIndex === "number" &&
    Number.isInteger(raw.correctOptionIndex) &&
    raw.correctOptionIndex >= 0 &&
    raw.correctOptionIndex < options.length
      ? raw.correctOptionIndex
      : -1;
  if (correctOptionIndex === -1) reasons.push("Invalid correctOptionIndex");

  if (reasons.length > 0) {
    return { valid: false, index, id: id || undefined, reasons };
  }

  return {
    valid: true,
    record: {
      id,
      conceptId:
        typeof raw.conceptId === "string" && raw.conceptId.trim()
          ? raw.conceptId.trim()
          : "UNKNOWN_CONCEPT",
      topicId:
        typeof raw.topicId === "string" && raw.topicId.trim()
          ? raw.topicId.trim()
          : "UNKNOWN_TOPIC",
      subjectId:
        typeof raw.subjectId === "string" && raw.subjectId.trim()
          ? raw.subjectId.trim()
          : "UNKNOWN_SUBJECT",
      mode:
        typeof raw.mode === "string" && raw.mode.trim()
          ? raw.mode.trim()
          : "UNKNOWN_MODE",
      questionText,
      options,
      correctOptionIndex,
      explanation: typeof raw.explanation === "string" ? raw.explanation.trim() : "",
      verificationStatus:
        typeof raw.meta?.verificationStatus === "string"
          ? raw.meta.verificationStatus
          : "UNKNOWN",
      source:
        typeof raw.meta?.source === "string" && raw.meta.source.trim()
          ? raw.meta.source.trim()
          : "UNKNOWN_SOURCE",
    },
  };
}

export function classifyQuestionFormat(stem: string, mode: string): DerivedQuestionFormat {
  const lower = stem.toLowerCase();
  if (/\b(assertion|reason)\b/.test(lower)) return "ASSERTION_REASON";
  if (/\b(except|not true|false|least likely|avoid|never|contraindicated|incorrect)\b/.test(lower)) {
    return "NEGATIVE_STEM";
  }
  if (/\b(calculate|infusion rate|ml\/hr|drops\/min|gtt\/min|dose|dosage|mg\/kg|bmi|edd|apgar score|gcs)\b/.test(lower) || /\d+\s*(ml|mg|mcg|kg|hr|hours|min)\b/.test(lower)) {
    return "CALCULATION";
  }
  if (/\b(first|priority|initial|immediate|most appropriate|next action|best action|most important)\b/.test(lower)) {
    return "PRIORITY_SETTING";
  }
  if (
    mode === "CASE_RECOGNITION" ||
    /\b(year-old|yo |patient presents|client presents|admitted with|complaining of|history of|post-op|postoperative|pregnant woman|neonate|infant)\b/.test(lower)
  ) {
    return "CLINICAL_SCENARIO";
  }
  if (/\b(why|mechanism|pathophysiology|causes|difference between|characteristic of|associated with|results in|due to)\b/.test(lower)) {
    return "CONCEPTUAL";
  }
  return "DIRECT_FACTUAL";
}

function deriveCognitiveDemand(format: DerivedQuestionFormat): DerivedCognitiveDemand {
  switch (format) {
    case "CLINICAL_SCENARIO":
    case "PRIORITY_SETTING":
      return "CLINICAL_REASONING";
    case "CALCULATION":
      return "APPLICATION";
    case "ASSERTION_REASON":
      return "ANALYSIS";
    case "CONCEPTUAL":
    case "NEGATIVE_STEM":
      return "UNDERSTANDING";
    default:
      return "RECALL";
  }
}

function deriveDifficultyIndicator(
  format: DerivedQuestionFormat,
  stemWords: number
): DifficultyIndicator {
  if (format === "CLINICAL_SCENARIO" || format === "ASSERTION_REASON" || format === "PRIORITY_SETTING") {
    return stemWords >= 22 ? "HIGH" : "MODERATE";
  }
  if (format === "CALCULATION" || format === "NEGATIVE_STEM" || format === "CONCEPTUAL") {
    return "MODERATE";
  }
  return stemWords <= 12 ? "LOW" : "MODERATE";
}

const CONSTRUCTION_GUIDANCE: Record<DerivedQuestionFormat, string> = {
  DIRECT_FACTUAL: "State one unambiguous nursing fact question with 4 parallel-length clinical options and 3 plausible same-category distractors.",
  CONCEPTUAL: "Test mechanism, indication, or pathophysiologic relationship rather than rote phrasing.",
  CLINICAL_SCENARIO: "Open with concise age/context + presenting clue + vital/finding, then ask for the single best nursing judgment.",
  PRIORITY_SETTING: "Provide 4 clinically valid actions where only 1 satisfies ABC/safety/Maslow priority order.",
  CALCULATION: "Specify complete units, weight/time parameters, and verify numeric answer deterministically against rounding tolerance.",
  ASSERTION_REASON: "Present paired clinical assertion and rationale statements requiring evaluation of both truth and causal linkage.",
  NEGATIVE_STEM: "Highlight the negation clearly (e.g., EXCEPT / LEAST likely) and avoid double negatives.",
};

export function extractQuestionFeatures(record: ValidatedQuestionRecord): QuestionFeatureRecord {
  const format = classifyQuestionFormat(record.questionText, record.mode);
  const stemWordCount = wordCount(record.questionText);
  const optionLengths = record.options.map((o) => o.trim().length);
  const maxOptLen = Math.max(...optionLengths);
  const correctLen = optionLengths[record.correctOptionIndex];
  const longestCount = optionLengths.filter((l) => l === maxOptLen).length;
  const correctOptionIsLongest = correctLen === maxOptLen && longestCount === 1;
  const optionAvgWordCount = round1(
    record.options.reduce((sum, o) => sum + wordCount(o), 0) / record.options.length
  );

  return {
    id: record.id,
    explicit: {
      subjectId: record.subjectId,
      topicId: record.topicId,
      conceptId: record.conceptId,
      mode: record.mode,
      optionCount: record.options.length,
      correctOptionIndex: record.correctOptionIndex,
      explanationLength: record.explanation.length,
      verificationStatus: record.verificationStatus,
      source: record.source,
    },
    derived: {
      format,
      isClinicalScenario: format === "CLINICAL_SCENARIO" || format === "PRIORITY_SETTING",
      cognitiveDemand: deriveCognitiveDemand(format),
      difficultyIndicator: deriveDifficultyIndicator(format, stemWordCount),
      stemWordCount,
      optionAvgWordCount,
      correctOptionIsLongest,
      explanationHasOptionBreakdown: /incorrect\s*[-:]/i.test(record.explanation),
      explanationHasMemoryTrick: /\b(trick|mnemonic|remember)\s*:/i.test(record.explanation),
      normalizedStemHash: sha256(normalizeStem(record.questionText)).slice(0, 16),
    },
  };
}

/**
 * Pure deterministic analysis of a raw question array.
 * Produces an immutable, versioned NorcetPatternProfile without mutating inputs.
 */
export function analyzeNorcetDataset(
  rawQuestions: SourceQuestionInput[],
  options: { analyzedAt?: string } = {}
): NorcetPatternProfile {
  const canonicalSerialized = JSON.stringify(rawQuestions);
  const datasetHashSha256 = sha256(canonicalSerialized);
  const analyzedAt = options.analyzedAt ?? new Date().toISOString();

  const features: QuestionFeatureRecord[] = [];
  const invalidRecordSummaries: { index: number; id?: string; reasons: string[] }[] = [];

  for (let i = 0; i < rawQuestions.length; i++) {
    const check = validateSourceQuestion(rawQuestions[i], i);
    if (!check.valid) {
      invalidRecordSummaries.push({ index: check.index, id: check.id, reasons: check.reasons });
      continue;
    }
    features.push(extractQuestionFeatures(check.record));
  }

  const bySubject: Record<string, number> = {};
  const byMode: Record<string, number> = {};
  const byFormat: Record<string, number> = {};
  const byCognitiveDemand: Record<string, number> = {};
  const byDifficultyIndicator: Record<string, number> = {};
  const byOptionCount: Record<string, number> = {};
  const byCorrectOptionIndex: Record<string, number> = {};
  const byVerificationStatus: Record<string, number> = {};

  const stemHashes = new Set<string>();
  const topics = new Set<string>();
  const concepts = new Set<string>();
  const sources = new Set<string>();
  const explanationLengths: number[] = [];

  let longestCorrectCount = 0;
  let optionWordSum = 0;
  let varianceItems = 0;
  let breakdownCount = 0;
  let trickCount = 0;

  const subjectAcc = new Map<
    string,
    {
      count: number;
      topics: Set<string>;
      concepts: Set<string>;
      formats: Record<string, number>;
      cognitives: Record<string, number>;
      modes: Record<string, number>;
      corrects: Record<string, number>;
      stemWords: number;
      expChars: number;
    }
  >();

  const topicAcc = new Map<
    string,
    {
      subjectId: string;
      count: number;
      concepts: Set<string>;
      formats: Record<string, number>;
    }
  >();

  for (const f of features) {
    inc(bySubject, f.explicit.subjectId);
    inc(byMode, f.explicit.mode);
    inc(byFormat, f.derived.format);
    inc(byCognitiveDemand, f.derived.cognitiveDemand);
    inc(byDifficultyIndicator, f.derived.difficultyIndicator);
    inc(byOptionCount, String(f.explicit.optionCount));
    inc(byCorrectOptionIndex, String(f.explicit.correctOptionIndex));
    inc(byVerificationStatus, f.explicit.verificationStatus);

    stemHashes.add(f.derived.normalizedStemHash);
    topics.add(f.explicit.topicId);
    concepts.add(f.explicit.conceptId);
    sources.add(f.explicit.source);
    explanationLengths.push(f.explicit.explanationLength);

    if (f.derived.correctOptionIsLongest) {
      longestCorrectCount++;
      varianceItems++;
    }
    optionWordSum += f.derived.optionAvgWordCount;
    if (f.derived.explanationHasOptionBreakdown) breakdownCount++;
    if (f.derived.explanationHasMemoryTrick) trickCount++;

    let s = subjectAcc.get(f.explicit.subjectId);
    if (!s) {
      s = {
        count: 0,
        topics: new Set(),
        concepts: new Set(),
        formats: {},
        cognitives: {},
        modes: {},
        corrects: {},
        stemWords: 0,
        expChars: 0,
      };
      subjectAcc.set(f.explicit.subjectId, s);
    }
    s.count++;
    s.topics.add(f.explicit.topicId);
    s.concepts.add(f.explicit.conceptId);
    inc(s.formats, f.derived.format);
    inc(s.cognitives, f.derived.cognitiveDemand);
    inc(s.modes, f.explicit.mode);
    inc(s.corrects, String(f.explicit.correctOptionIndex));
    s.stemWords += f.derived.stemWordCount;
    s.expChars += f.explicit.explanationLength;

    let t = topicAcc.get(f.explicit.topicId);
    if (!t) {
      t = { subjectId: f.explicit.subjectId, count: 0, concepts: new Set(), formats: {} };
      topicAcc.set(f.explicit.topicId, t);
    }
    t.count++;
    t.concepts.add(f.explicit.conceptId);
    inc(t.formats, f.derived.format);
  }

  const totalValid = features.length;
  const subjectProfiles: SubjectPatternProfile[] = [...subjectAcc.entries()]
    .map(([subjectId, s]) => ({
      subjectId,
      questionCount: s.count,
      sharePercent: totalValid > 0 ? round1((s.count / totalValid) * 100) : 0,
      topicCount: s.topics.size,
      conceptCount: s.concepts.size,
      formatDistribution: s.formats,
      cognitiveDistribution: s.cognitives,
      modeDistribution: s.modes,
      correctOptionDistribution: s.corrects,
      avgStemWords: round1(s.stemWords / s.count),
      avgExplanationChars: Math.round(s.expChars / s.count),
    }))
    .sort((a, b) => b.questionCount - a.questionCount || a.subjectId.localeCompare(b.subjectId));

  const topicProfiles: TopicPatternProfile[] = [...topicAcc.entries()]
    .map(([topicId, t]) => {
      const sortedFormats = Object.entries(t.formats).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
      return {
        topicId,
        subjectId: t.subjectId,
        questionCount: t.count,
        conceptCount: t.concepts.size,
        formatDistribution: t.formats,
        dominantFormat: (sortedFormats[0]?.[0] ?? "DIRECT_FACTUAL") as DerivedQuestionFormat,
      };
    })
    .sort((a, b) => b.questionCount - a.questionCount || a.topicId.localeCompare(b.topicId));

  const recurringStructures = (Object.entries(byFormat) as [DerivedQuestionFormat, number][])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([format, count]) => ({
      format,
      count,
      sharePercent: totalValid > 0 ? round1((count / totalValid) * 100) : 0,
      constructionGuidance: CONSTRUCTION_GUIDANCE[format],
    }));

  return {
    schemaVersion: "1.0.0",
    engineVersion: PATTERN_ENGINE_VERSION,
    datasetHashSha256,
    analyzedAt,
    totals: {
      inputRecords: rawQuestions.length,
      validRecords: totalValid,
      invalidRecords: invalidRecordSummaries.length,
      uniqueNormalizedStems: stemHashes.size,
      exactDuplicateStems: totalValid - stemHashes.size,
      uniqueSubjects: subjectAcc.size,
      uniqueTopics: topics.size,
      uniqueConcepts: concepts.size,
      uniqueSources: sources.size,
    },
    invalidRecordSummaries,
    dataProvenance: {
      explicitFields: [
        "id",
        "subjectId",
        "topicId",
        "conceptId",
        "mode",
        "options.length",
        "correctOptionIndex",
        "explanation.length",
        "meta.verificationStatus",
        "meta.source",
      ],
      derivedFields: [
        "format",
        "isClinicalScenario",
        "cognitiveDemand",
        "difficultyIndicator",
        "stemWordCount",
        "optionAvgWordCount",
        "correctOptionIsLongest",
        "explanationHasOptionBreakdown",
        "explanationHasMemoryTrick",
        "normalizedStemHash",
      ],
      inferredFields: [],
      unknownFields: [
        "officialDifficultyLabel",
        "examYearInGen2QuestionRecord",
        "officialNorcetBlueprintWeights",
        "empiricalStudentPassRate",
        "predictiveAccuracy",
      ],
    },
    distributions: {
      bySubject,
      byMode,
      byFormat,
      byCognitiveDemand,
      byDifficultyIndicator,
      byOptionCount,
      byCorrectOptionIndex,
      byVerificationStatus,
    },
    distractorAnalysis: {
      avgOptionWordCount: totalValid > 0 ? round1(optionWordSum / totalValid) : 0,
      correctOptionIsLongestCount: longestCorrectCount,
      correctOptionIsLongestPercent: totalValid > 0 ? round1((longestCorrectCount / totalValid) * 100) : 0,
      optionLengthVarianceItems: varianceItems,
    },
    explanationAnalysis: {
      minChars: explanationLengths.length > 0 ? Math.min(...explanationLengths) : 0,
      medianChars: median(explanationLengths),
      maxChars: explanationLengths.length > 0 ? Math.max(...explanationLengths) : 0,
      withOptionBreakdownCount: breakdownCount,
      withMemoryTrickCount: trickCount,
    },
    subjectProfiles,
    topicProfiles,
    recurringStructures,
  };
}

/**
 * Produces a structural generation brief for the existing NORCET generator
 * from a computed pattern profile (without injecting clinical facts).
 */
export function buildPatternGenerationBrief(
  profile: NorcetPatternProfile,
  target: {
    subjectId: string;
    topicId: string;
    conceptId: string;
    format?: DerivedQuestionFormat;
    difficultyTarget?: "EASY" | "MODERATE" | "HARD";
  }
): PatternGenerationBrief {
  const topicProfile = profile.topicProfiles.find((t) => t.topicId === target.topicId);
  const questionFormat = target.format ?? topicProfile?.dominantFormat ?? "CLINICAL_SCENARIO";
  return {
    patternProfileVersion: profile.schemaVersion,
    datasetHashSha256: profile.datasetHashSha256,
    targetSubjectId: target.subjectId,
    targetTopicId: target.topicId,
    targetConceptId: target.conceptId,
    questionFormat,
    difficultyTarget: target.difficultyTarget ?? "MODERATE",
    cognitiveDemand: deriveCognitiveDemand(questionFormat),
    clinicalScenarioPattern: CONSTRUCTION_GUIDANCE[questionFormat],
    distractorConstructionGuidance: [
      "Provide exactly 3 incorrect distractors mapped with explicit optionIndex (0..3, excluding correctOptionIndex).",
      "Match option grammatical structure and word length across all 4 options so the correct answer is not uniquely longest.",
      "Use clinically plausible misconceptions from the same domain rather than obvious throwaway options.",
    ],
    provenanceNote: "STRUCTURAL_GUIDANCE_ONLY_NO_CLINICAL_FACTS",
  };
}
