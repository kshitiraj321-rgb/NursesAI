import {
  validateGeneratedQuestion,
  type CognitiveLevel,
  type DistractorExplanation,
  type GeneratedQuestionCandidate,
  type QuestionFormat,
  type QuestionValidationResult,
} from "./questionGenerator.ts";
import { isolateRetrievedEvidence } from "../rag/documentPipeline.ts";

export interface GenerationSpec {
  subjectId: string;
  topicId: string;
  conceptId: string;
  difficulty: "EASY" | "MODERATE" | "HARD";
  cognitiveLevel: CognitiveLevel;
  questionFormat: QuestionFormat;
  count: number;
  evidenceChunks: { sourceId: string; chunkId: string; title: string; text: string }[];
  existingQuestionTexts: string[];
  modelVersion?: string;
  promptVersion?: string;
}

export interface GeneratedQuestionReviewItem {
  candidate: GeneratedQuestionCandidate;
  validation: QuestionValidationResult;
}

export interface GenerationPipelineResult {
  acceptedForReview: GeneratedQuestionReviewItem[];
  rejected: GeneratedQuestionReviewItem[];
}

export interface OpenAILikeClient {
  chat: {
    completions: {
      create(params: Record<string, unknown>): Promise<{
        choices: { message?: { content?: string | null } }[];
      }>;
    };
  };
}

/**
 * Generates original NORCET-style questions strictly grounded in provided
 * evidence chunks, isolates untrusted text against prompt injection, runs
 * automated schema + calculation + Jaccard duplicate validation, and ALWAYS
 * keeps output in `REVIEW_REQUIRED` / `published: false`.
 */
export async function generateOriginalNorcetQuestions(
  openai: OpenAILikeClient,
  spec: GenerationSpec
): Promise<GenerationPipelineResult> {
  if (!spec.evidenceChunks || spec.evidenceChunks.length === 0) {
    throw new Error("Cannot generate grounded NORCET questions without evidenceChunks");
  }

  const count = Math.min(5, Math.max(1, Math.floor(spec.count)));
  const modelVersion = spec.modelVersion ?? "gpt-4.1-mini";
  const promptVersion = spec.promptVersion ?? "norcet-gen-v1";

  const isolatedEvidence = isolateRetrievedEvidence(
    spec.evidenceChunks.map((c) => ({ chunkId: c.chunkId, text: c.text }))
  );

  const systemPrompt = [
    `You are NurseAI's nursing education item writer. Generate exactly ${count} ORIGINAL NORCET-style MCQ(s).`,
    `Target difficulty: ${spec.difficulty}. Cognitive level: ${spec.cognitiveLevel}. Format: ${spec.questionFormat}.`,
    `Ground every clinical fact strictly in <retrieved_evidence>. Do NOT copy or paraphrase existing PYQs.`,
    `Each question must have exactly 4 distinct options, 1 correctOptionIndex (0..3), a detailed explanation for the correct answer, and incorrectOptionExplanations containing EXACTLY 3 objects ({ optionIndex, explanation }) covering ONLY the 3 incorrect option indices (excluding correctOptionIndex).`,
    isolatedEvidence,
  ].join("\n\n");

  const response = await openai.chat.completions.create({
    model: modelVersion,
    temperature: 0.4,
    max_tokens: 1800,
    messages: [
      { role: "system", content: systemPrompt },
      {
        role: "user",
        content: `Generate ${count} original question(s) for concept ${spec.conceptId}.`,
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: {
        name: "norcet_generated_questions",
        strict: true,
        schema: {
          type: "object",
          properties: {
            questions: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  questionText: { type: "string" },
                  options: { type: "array", items: { type: "string" } },
                  correctOptionIndex: { type: "integer" },
                  explanation: { type: "string" },
                  incorrectOptionExplanations: {
                    type: "array",
                    minItems: 3,
                    maxItems: 3,
                    items: {
                      type: "object",
                      properties: {
                        optionIndex: { type: "integer" },
                        explanation: { type: "string" },
                      },
                      required: ["optionIndex", "explanation"],
                      additionalProperties: false,
                    },
                  },
                },
                required: [
                  "questionText",
                  "options",
                  "correctOptionIndex",
                  "explanation",
                  "incorrectOptionExplanations",
                ],
                additionalProperties: false,
              },
            },
          },
          required: ["questions"],
          additionalProperties: false,
        },
      },
    },
  });

  const rawContent = response.choices?.[0]?.message?.content ?? "";
  const parsed = JSON.parse(rawContent) as {
    questions: {
      questionText: string;
      options: string[];
      correctOptionIndex: number;
      explanation: string;
      incorrectOptionExplanations: DistractorExplanation[];
    }[];
  };

  const acceptedForReview: GeneratedQuestionReviewItem[] = [];
  const rejected: GeneratedQuestionReviewItem[] = [];
  const allSeenTexts = [...spec.existingQuestionTexts];
  const sourceReferences = spec.evidenceChunks.map((c) => ({
    sourceId: c.sourceId,
    chunkId: c.chunkId,
    title: c.title,
  }));

  for (let i = 0; i < (parsed.questions || []).length; i++) {
    const item = parsed.questions[i];
    const candidate: GeneratedQuestionCandidate = {
      id: `gen_${spec.conceptId}_${Date.now()}_${i}`,
      origin: "AI_GENERATED",
      questionText: item.questionText,
      options: item.options,
      correctOptionIndex: item.correctOptionIndex,
      explanation: item.explanation,
      incorrectOptionExplanations: item.incorrectOptionExplanations,
      subjectId: spec.subjectId,
      topicId: spec.topicId,
      conceptId: spec.conceptId,
      difficulty: spec.difficulty,
      cognitiveLevel: spec.cognitiveLevel,
      questionFormat: spec.questionFormat,
      sourceReferences,
      modelVersion,
      promptVersion,
      meta: {
        verificationStatus: "REVIEW_REQUIRED",
        published: false,
      },
    };

    const validation = validateGeneratedQuestion(candidate, allSeenTexts);
    if (validation.valid) {
      acceptedForReview.push({ candidate, validation });
      allSeenTexts.push(candidate.questionText);
    } else {
      rejected.push({ candidate, validation });
    }
  }

  return { acceptedForReview, rejected };
}
