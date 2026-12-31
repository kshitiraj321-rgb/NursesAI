/**
 * Typed Integration Contract & Orchestrator:
 *   Pattern Profile (structure only)
 *     + Nursing Knowledge RAG (approved authoritative evidence)
 *     -> NORCET Question Generator
 *     -> Automated Validation & Duplicate Check
 *     -> Governance Review Queue (`AI_GENERATED`, `REVIEW_REQUIRED`, `published: false`)
 *
 * Keeps `patternEngine.ts` strictly independent of RAG (zero circular imports).
 */
import {
  buildPatternGenerationBrief,
  type DerivedQuestionFormat,
  type NorcetPatternProfile,
  type PatternGenerationBrief,
} from "./patternEngine.ts";
import {
  generateOriginalNorcetQuestions,
  type GeneratedQuestionReviewItem,
  type OpenAILikeClient,
} from "./generationPipeline.ts";
import type { CognitiveLevel, QuestionFormat } from "./questionGenerator.ts";
import {
  retrieveHybrid,
  type HybridRetrievalResponse,
  type IndexedChunk,
} from "../rag/hybridRetriever.ts";

export interface IntegratedGenerationRequest {
  patternProfile: NorcetPatternProfile;
  target: {
    subjectId: string;
    topicId: string;
    conceptId: string;
    query: string;
    format?: DerivedQuestionFormat;
    difficultyTarget?: "EASY" | "MODERATE" | "HARD";
  };
  knowledgeIndex: IndexedChunk[];
  existingQuestionTexts: string[];
  previouslyGeneratedTexts?: string[];
  count?: number;
  topK?: number;
  now?: Date;
}

export interface IntegratedGenerationOutcome {
  status: "GENERATED_FOR_REVIEW" | "INSUFFICIENT_EVIDENCE";
  brief: PatternGenerationBrief;
  retrieval: {
    retrievedChunkIds: string[];
    excludedCount: number;
    potentialConflict: boolean;
    conflictNote?: string;
  };
  acceptedForReview: GeneratedQuestionReviewItem[];
  rejected: GeneratedQuestionReviewItem[];
  answerPositionDistribution: Record<string, number>;
  governanceGuarantee: {
    origin: "AI_GENERATED";
    verificationStatus: "REVIEW_REQUIRED";
    published: false;
  };
}

/**
 * Pure helper to assert governance invariants on every accepted item.
 * Never allows automatic promotion to HUMAN_VERIFIED or PUBLISHED.
 */
export function isGovernanceCompliantForReview(item: GeneratedQuestionReviewItem): boolean {
  return (
    item.candidate.origin === "AI_GENERATED" &&
    item.candidate.meta.verificationStatus === "REVIEW_REQUIRED" &&
    item.candidate.meta.published === false &&
    Array.isArray(item.candidate.sourceReferences) &&
    item.candidate.sourceReferences.length > 0 &&
    item.validation.valid
  );
}

/**
 * Executes the complete governed workflow combining the independent Pattern
 * Engine brief with approved RAG retrieval before invoking question generation.
 */
export async function runEvidenceBackedNorcetGeneration(
  openai: OpenAILikeClient,
  request: IntegratedGenerationRequest
): Promise<IntegratedGenerationOutcome> {
  const brief = buildPatternGenerationBrief(request.patternProfile, {
    subjectId: request.target.subjectId,
    topicId: request.target.topicId,
    conceptId: request.target.conceptId,
    format: request.target.format,
    difficultyTarget: request.target.difficultyTarget,
  });

  // Production governance: strictly exclude REVIEW_REQUIRED / expired / withdrawn chunks
  const retrieval: HybridRetrievalResponse = retrieveHybrid(
    request.target.query,
    request.knowledgeIndex,
    {
      topK: request.topK ?? 5,
      includeReviewRequired: false,
      now: request.now,
    }
  );

  if (retrieval.results.length === 0) {
    return {
      status: "INSUFFICIENT_EVIDENCE",
      brief,
      retrieval: {
        retrievedChunkIds: [],
        excludedCount: retrieval.excludedCount,
        potentialConflict: false,
      },
      acceptedForReview: [],
      rejected: [],
      answerPositionDistribution: { "0": 0, "1": 0, "2": 0, "3": 0 },
      governanceGuarantee: {
        origin: "AI_GENERATED",
        verificationStatus: "REVIEW_REQUIRED",
        published: false,
      },
    };
  }

  const evidenceChunks = retrieval.results.map(({ chunk }) => ({
    sourceId: chunk.sourceId,
    chunkId: chunk.chunkId,
    title: chunk.title,
    text: chunk.text,
  }));

  const existingQuestionTexts = [
    ...request.existingQuestionTexts,
    ...(request.previouslyGeneratedTexts ?? []),
  ];

  const gen = await generateOriginalNorcetQuestions(openai, {
    subjectId: brief.targetSubjectId,
    topicId: brief.targetTopicId,
    conceptId: brief.targetConceptId,
    difficulty: brief.difficultyTarget,
    cognitiveLevel: brief.cognitiveDemand as CognitiveLevel,
    questionFormat: brief.questionFormat as QuestionFormat,
    count: request.count ?? 1,
    evidenceChunks,
    existingQuestionTexts,
  });

  // Enforce governance invariants strictly
  const acceptedForReview: GeneratedQuestionReviewItem[] = [];
  const rejected: GeneratedQuestionReviewItem[] = [...gen.rejected];
  const answerPositionDistribution: Record<string, number> = {
    "0": 0,
    "1": 0,
    "2": 0,
    "3": 0,
  };

  for (const item of gen.acceptedForReview) {
    if (!isGovernanceCompliantForReview(item)) {
      rejected.push({
        candidate: item.candidate,
        validation: {
          ...item.validation,
          valid: false,
          errors: [
            ...item.validation.errors,
            "Failed mandatory governance invariant (AI_GENERATED / REVIEW_REQUIRED / published=false / citations)",
          ],
        },
      });
      continue;
    }
    acceptedForReview.push(item);
    const key = String(item.candidate.correctOptionIndex);
    answerPositionDistribution[key] = (answerPositionDistribution[key] ?? 0) + 1;
  }

  return {
    status: "GENERATED_FOR_REVIEW",
    brief,
    retrieval: {
      retrievedChunkIds: retrieval.results.map((r) => r.chunk.chunkId),
      excludedCount: retrieval.excludedCount,
      potentialConflict: retrieval.potentialConflict,
      conflictNote: retrieval.conflictNote,
    },
    acceptedForReview,
    rejected,
    answerPositionDistribution,
    governanceGuarantee: {
      origin: "AI_GENERATED",
      verificationStatus: "REVIEW_REQUIRED",
      published: false,
    },
  };
}
