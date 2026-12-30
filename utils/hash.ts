// Simple, fast string hash function (cyrb53)
// Generates a stable 53-bit integer hash from a string, which we then convert to a base36 string.
// This is perfect for stable document IDs that won't collide for the same question text.

export const cyrb53 = (str: string, seed = 0) => {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed;
  for (let i = 0, ch; i < str.length; i++) {
    ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
};

export const generateMistakeId = (topic: string, question: string) => {
  const safeTopic = (topic || "general").replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
  const hash = cyrb53(question).toString(36);
  return `${safeTopic}_${hash}`;
};

export interface LegacyMistakeDocInput {
  question: string;
  options: string[];
  answer: string;
  explanation?: string;
  year?: number | string;
  topic: string;
  sourceType: string;
  subject: string;
  mistakeCountIncrement: unknown;
  serverTimestampValue: unknown;
}

/**
 * Pure builder for legacy `users/{uid}/mistakeBank/{hash}` merge writes.
 * Only sets `createdAt` when `isExisting` is false so original `createdAt` /
 * `firstFailedAt` is never overwritten on subsequent failed attempts.
 */
export const buildLegacyMistakeDoc = (
  data: LegacyMistakeDocInput,
  isExisting: boolean
): Record<string, unknown> => {
  const payload: Record<string, unknown> = {
    question: data.question,
    options: data.options,
    answer: data.answer,
    sourceType: data.sourceType,
    subject: data.subject,
    topic: data.topic,
    mastered: false,
    mistakeCount: data.mistakeCountIncrement,
    lastFailedAt: data.serverTimestampValue,
  };

  if (data.explanation !== undefined) {
    payload.explanation = data.explanation;
  }
  if (data.year !== undefined) {
    payload.year = data.year;
  }
  if (!isExisting) {
    payload.createdAt = data.serverTimestampValue;
  }

  return payload;
};
