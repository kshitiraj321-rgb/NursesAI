import OpenAI from "openai";
import { isProvenanceEligible, processCitations } from "./validation.ts";
import { createSafeLogger, sanitizeErrorMessage } from "../middleware/security.js";
import type {
  ResponseEnvelope,
  CompletionState,
  RetrievalResult,
  RetrievalContextBundle,
} from "./contracts.ts";

const logger = createSafeLogger();

const ALLOWED_MESSAGE_ROLES = new Set(["user", "assistant"]);
const ALLOWED_ASK_MODES = new Set(["summary", "fullAnswer", "quiz", "clinicalReference"]);
const MAX_MESSAGE_LENGTH = 4000;
const MAX_CONTEXT_SIZE_TOKENS = 2000;
const OPENAI_TIMEOUT_MS = 25_000;

function validateClientMessages(messages: unknown): { ok: true } | { ok: false; error: string } {
  if (!messages || !Array.isArray(messages) || messages.length === 0) {
    return { ok: false, error: "Messages missing" };
  }
  for (const msg of messages) {
    if (!msg || typeof msg !== "object") {
      return { ok: false, error: "Invalid message entry" };
    }
    const candidate = msg as { role?: unknown; content?: unknown };
    if (typeof candidate.role !== "string" || !ALLOWED_MESSAGE_ROLES.has(candidate.role)) {
      return { ok: false, error: "Invalid message role: only 'user' and 'assistant' are allowed" };
    }
    if (typeof candidate.content !== "string") {
      return { ok: false, error: "Message content must be a string" };
    }
    if (candidate.content.length > MAX_MESSAGE_LENGTH) {
      return {
        ok: false,
        error: `Message content exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`,
      };
    }
  }
  return { ok: true };
}

function hasEligibleClinicalEvidence(context: RetrievalResult[], now: Date = new Date()): boolean {
  return context.some((chunk) => isProvenanceEligible(chunk.provenance, now).eligible);
}

function calculateTokenBudget(mode: string, contextSizeTokens: number): number {
  const safetyBuffer = 150;
  let modeBaseline = 0;
  if (mode === "quiz") {
    modeBaseline = 600;
  } else if (mode === "fullAnswer") {
    modeBaseline = 1500;
  } else if (mode === "clinicalReference") {
    modeBaseline = 500;
  } else {
    modeBaseline = 600; // summary
  }
  return modeBaseline + contextSizeTokens + safetyBuffer;
}

function normalizeRetrievalBundle(
  raw: RetrievalResult[] | RetrievalContextBundle
): { results: RetrievalResult[]; potentialConflict: boolean; conflictNote?: string } {
  if (Array.isArray(raw)) {
    return { results: raw, potentialConflict: false };
  }
  return {
    results: Array.isArray(raw?.results) ? raw.results : [],
    potentialConflict: Boolean(raw?.potentialConflict),
    conflictNote: raw?.conflictNote,
  };
}

export const createAskV2Route = (
  openai: OpenAI, 
  getRetrievalContext: (query: string) => RetrievalResult[] | RetrievalContextBundle = () => [] // Defaults to empty for live production route
) => async (req: any, res: any) => {
  try {
    const { messages, mode: rawMode } = req.body ?? {};

    let mode: string | undefined;
    if (rawMode === undefined || rawMode === null || rawMode === "") {
      mode = "summary";
    } else if (typeof rawMode === "string" && ALLOWED_ASK_MODES.has(rawMode)) {
      mode = rawMode;
    } else {
      return res.status(400).json({
        error: "Invalid mode: allowed values are 'summary', 'fullAnswer', 'quiz', or 'clinicalReference'",
      });
    }

    const validation = validateClientMessages(messages);
    if (!validation.ok) {
      return res.status(400).json({ error: validation.error });
    }

    const cleanMessages = messages.filter((msg: any) => msg.content !== "Thinking...");
    const latestUserMessage =
      [...cleanMessages]
        .reverse()
        .find((msg: any) => msg && msg.role === "user" && typeof msg.content === "string")
        ?.content ?? "";
    const now = new Date();
    const retrievalBundle = normalizeRetrievalBundle(getRetrievalContext(latestUserMessage));
    const currentContext = retrievalBundle.results;
    const hasConflict = retrievalBundle.potentialConflict;
    const conflictNote = retrievalBundle.conflictNote;

    const isClinical = mode === "clinicalReference";

    // DETERMINISTIC CLINICAL SAFETY GATE - BEFORE GENERATION
    if (isClinical) {
      if (!hasEligibleClinicalEvidence(currentContext, now)) {
        return res.json({
          answer: "I cannot provide a clinical recommendation because insufficient authorized evidence was retrieved.",
          citations: [],
          isComplete: false,
          completionStatus: "SAFETY_REFUSAL",
          evidenceState: { isAiGenerated: false, missingEvidence: true, safetyState: "UNSAFE" }
        });
      }
    }

    if (mode === "quiz") {
      if (!hasEligibleClinicalEvidence(currentContext, now)) {
        return res.json({
          answer: "I cannot generate a quiz because sufficient authorized evidence was unavailable.",
          citations: [],
          isComplete: false,
          completionStatus: "SAFETY_REFUSAL",
          evidenceState: { isAiGenerated: false, missingEvidence: true, safetyState: "UNSAFE" }
        });
      }
    }

    let systemPrompt = "";
    if (mode === "quiz") {
      systemPrompt = `You are NurseAI, generating a Quiz. If verified evidence is available, generate exactly 5 MCQs based strictly on the evidence. Each MCQ must have exactly 4 options, a correct answer, and an explanation. Do not fabricate facts. If sufficient verified evidence is NOT available, do not generate unsupported MCQs (return an empty quiz array) and clearly provide a refusal message in the 'answer' field.`;
    } else if (mode === "fullAnswer") {
      systemPrompt = `You are NurseAI, an expert clinical nursing tutor. You are generating a Detailed Exam-Oriented Answer. 
Use this exact structure ONLY if supported by evidence:
### Definition
### Etiology & Pathophysiology
### Clinical Manifestations
### Nursing Management
### Complications

Rule: Include only sections supported by the retrieval context. Do not invent missing sections. If verified retrieval evidence is unavailable, you must clearly state that evidence is unavailable rather than fabricate clinical/nursing facts. Your response must be genuinely detailed compared to a simple summary.`;
    } else if (mode === "clinicalReference") {
      systemPrompt = `You are NurseAI, generating a Clinical/Reference response. Provide an exact factual answer based strictly on the provided evidence context. Do not fabricate clinical facts (doses, vitals, scales). If evidence is missing, refuse. Include source attribution. Include safety context.`;
    } else {
      systemPrompt = `You are NurseAI, generating a Quick Revision Summary. Provide a concise rapid-revision response. 
Use structured sections (e.g., ### Causes, ### Signs & Symptoms, ### Nursing Management) ONLY when supported by evidence.
Rule: Do not invent missing sections. No unsupported facts. If verified retrieval evidence is unavailable, you must clearly state that evidence is unavailable rather than fabricate clinical/nursing facts.`;
    }

    // Append retrieval context seam with dynamic eligibility count and publication metadata
    const eligibleCount = currentContext.filter(
      (chunk) => isProvenanceEligible(chunk.provenance, now).eligible
    ).length;
    systemPrompt += `\n\n--- RETRIEVAL CONTEXT (Eligible Chunks: ${eligibleCount}/${currentContext.length}) ---\n`;
    let contextSizeTokens = 0; // naive estimation
    currentContext.forEach(chunk => {
      const pubDate = chunk.provenance?.publicationDate
        ? ` | Date: ${chunk.provenance.publicationDate}`
        : "";
      const sourceTitle = chunk.provenance?.title
        ? ` | Source: ${chunk.provenance.title}`
        : "";
      systemPrompt += `[CHUNK: ${chunk.chunkId}${sourceTitle}${pubDate}] ${chunk.text}\n`;
      contextSizeTokens += chunk.text.split(" ").length * 2;
    });

    if (hasConflict) {
      systemPrompt += `\n--- EVIDENCE CONFLICT DETECTED ---\n`;
      systemPrompt += `${conflictNote || "Retrieved sources contain potentially conflicting guidance."}\n`;
      systemPrompt += `MANDATORY RULE: Explicitly acknowledge the material conflict in your answer. Present each source's position with its source title and publication date (if provided). Do NOT silently pick one source as definitive and do NOT fabricate a reconciled clinical recommendation.\n`;
    }

    const cappedContextSizeTokens = Math.min(contextSizeTokens, MAX_CONTEXT_SIZE_TOKENS);
    const maxTokens = calculateTokenBudget(mode, cappedContextSizeTokens);

    const baseProperties: any = {
      answer: { type: "string" },
      citations: {
        type: "array",
        items: {
          type: "object",
          properties: {
            chunkId: { type: "string" }
          },
          required: ["chunkId"],
          additionalProperties: false
        }
      }
    };
    
    const requiredFields = ["answer", "citations"];

    if (mode === "quiz") {
      baseProperties.quiz = {
        type: "array",
        description: "Array of exactly 5 MCQs if evidence is available, or empty if evidence is unavailable.",
        minItems: 5,
        maxItems: 5,
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            options: { type: "array", items: { type: "string" }, minItems: 4, maxItems: 4 },
            correctAnswer: { type: "string" },
            explanation: { type: "string" }
          },
          required: ["question", "options", "correctAnswer", "explanation"],
          additionalProperties: false
        }
      };
      requiredFields.push("quiz");
    }

    const responseFormatSchema = {
      type: "json_schema" as const,
      json_schema: {
        name: "response_envelope",
        strict: true,
        schema: {
          type: "object",
          properties: baseProperties,
          required: requiredFields,
          additionalProperties: false
        }
      }
    };

    const response = await openai.chat.completions.create(
      {
        model: "gpt-4.1-mini",
        temperature: 0.3,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: systemPrompt },
          ...cleanMessages.slice(-6)
        ],
        response_format: responseFormatSchema,
      },
      { timeout: OPENAI_TIMEOUT_MS }
    );

    const finishReason = response.choices[0].finish_reason;
    const aiText = response.choices[0].message.content || "";

    let parsed: any;
    let completionStatus: CompletionState = "COMPLETE";
    
    try {
      parsed = JSON.parse(aiText);
      if (!parsed.citations || !Array.isArray(parsed.citations)) {
        parsed.citations = [];
        completionStatus = "MALFORMED_JSON";
      }
    } catch {
      completionStatus = "MALFORMED_JSON";
      return res.json({
        answer: "Failed to parse generated JSON.",
        citations: [],
        isComplete: false,
        completionStatus,
        evidenceState: { isAiGenerated: true, missingEvidence: false, safetyState: "SAFE" }
      });
    }

    // Backend Quiz Serialization and Validation
    if (mode === "quiz") {
      if (parsed.quiz && parsed.quiz.length === 5) {
        // Validate exactly 4 options per MCQ
        const isValidStructure = parsed.quiz.every((q: any) => q.options && q.options.length === 4);
        if (isValidStructure) {
          let quizMarkdown = "";
          parsed.quiz.forEach((q: any, i: number) => {
            quizMarkdown += `**Q${i + 1}. ${q.question}**\n`;
            q.options.forEach((opt: string, j: number) => {
              const letter = String.fromCharCode(65 + j);
              quizMarkdown += `- ${letter}) ${opt}\n`;
            });
            quizMarkdown += `\n*Correct Answer:* ${q.correctAnswer}\n*Explanation:* ${q.explanation}\n\n`;
          });
          parsed.answer = quizMarkdown.trim();
        } else {
          parsed.answer = "I cannot generate a quiz because the generated structure was invalid (must have exactly 4 options per question).";
          parsed.citations = [];
        }
      } else if (parsed.quiz && parsed.quiz.length > 0) {
        parsed.answer = "I cannot generate a quiz because the generated structure did not contain exactly 5 questions.";
        parsed.citations = [];
      } else {
        // Evidence was unavailable
        if (!parsed.answer || parsed.answer.trim() === "") {
           parsed.answer = "I cannot generate a quiz because sufficient authorized evidence was unavailable.";
        }
        parsed.citations = [];
      }
    }

    if (finishReason === "length") {
      completionStatus = "TRUNCATED_TOKENS";
    }

    // Pass deterministic generateId
    let idCounter = 1;
    const validCitations = processCitations(
      parsed.citations,
      currentContext,
      () => Date.now().toString() + "-" + (idCounter++),
      now
    );

    if (parsed.citations.length > 0 && validCitations.length === 0) {
      completionStatus = "MISSING_CITATION";
    }

    const missingEvidence =
      currentContext.length === 0 ||
      (parsed.citations.length > 0 && validCitations.length === 0);

    const isSummaryOrFull = !mode || mode === "summary" || mode === "fullAnswer";
    if (isSummaryOrFull && currentContext.length === 0 && completionStatus === "COMPLETE") {
      completionStatus = "INSUFFICIENT_EVIDENCE";
    }

    const envelope: ResponseEnvelope = {
      answer: parsed.answer,
      citations: validCitations,
      isComplete: completionStatus === "COMPLETE",
      completionStatus,
      evidenceState: {
        isAiGenerated: true,
        missingEvidence,
        safetyState: missingEvidence ? "UNSAFE" : "SAFE"
      },
      ...(hasConflict
        ? { conflict: { potentialConflict: true, conflictNote } }
        : {})
    };

    res.json(envelope);
  } catch (err: any) {
    logger.error("ask_v2_error", { err });
    res.status(500).json({ error: sanitizeErrorMessage(err) });
  }
};
