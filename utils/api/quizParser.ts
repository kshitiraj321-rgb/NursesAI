export interface ParsedQuizQuestion {
  question: string;
  options: [string, string, string, string];
  answer: string;
}

export class QuizParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "QuizParseError";
    Object.setPrototypeOf(this, QuizParseError.prototype);
  }
}

function stripCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenceMatch ? fenceMatch[1].trim() : trimmed;
}

/**
 * Parses and validates a raw LLM text response into a strict non-empty array of
 * 4-option multiple-choice quiz questions.
 *
 * Accepts optional surrounding markdown code fences (```json ... ``` or ``` ... ```).
 * Throws QuizParseError if the input is not valid JSON or violates the schema:
 * - non-empty array
 * - each item has non-empty string `question`
 * - each item has exactly 4 non-empty string `options`
 * - each item has non-empty string `answer` matching one of its `options`
 */
export function parseValidatedQuizArray(rawText: string): ParsedQuizQuestion[] {
  if (typeof rawText !== "string") {
    throw new QuizParseError("Quiz payload must be a string.");
  }

  const cleaned = stripCodeFences(rawText);
  if (!cleaned) {
    throw new QuizParseError("Quiz payload is empty.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch (err) {
    const detail = err instanceof Error ? err.message : "unknown JSON error";
    throw new QuizParseError(`Quiz payload is not valid JSON: ${detail}`);
  }

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new QuizParseError("Quiz payload must be a non-empty JSON array.");
  }

  return parsed.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new QuizParseError(`Quiz item at index ${index} must be an object.`);
    }

    const record = item as Record<string, unknown>;

    if (typeof record.question !== "string" || record.question.trim().length === 0) {
      throw new QuizParseError(
        `Quiz item at index ${index} must have a non-empty string "question".`
      );
    }

    if (!Array.isArray(record.options) || record.options.length !== 4) {
      throw new QuizParseError(
        `Quiz item at index ${index} must have exactly 4 "options".`
      );
    }

    const normalizedOptions = record.options.map((opt, optIdx) => {
      if (typeof opt !== "string" || opt.trim().length === 0) {
        throw new QuizParseError(
          `Quiz item at index ${index} option ${optIdx} must be a non-empty string.`
        );
      }
      return opt.trim();
    }) as [string, string, string, string];

    if (typeof record.answer !== "string" || record.answer.trim().length === 0) {
      throw new QuizParseError(
        `Quiz item at index ${index} must have a non-empty string "answer".`
      );
    }

    const normalizedAnswer = record.answer.trim();
    if (!normalizedOptions.includes(normalizedAnswer)) {
      throw new QuizParseError(
        `Quiz item at index ${index} "answer" must match one of its 4 options.`
      );
    }

    return {
      question: record.question.trim(),
      options: normalizedOptions,
      answer: normalizedAnswer,
    };
  });
}
