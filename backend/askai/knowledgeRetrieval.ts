import type { RetrievalResult } from "./contracts.ts";
import { isProvenanceEligible } from "./validation.ts";

export interface RetrievalOptions {
  topK?: number;
  now?: Date;
}

const DEFAULT_TOP_K = 5;

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "that",
  "this",
  "from",
  "are",
  "was",
  "were",
  "what",
  "when",
  "where",
  "which",
  "how",
  "who",
  "into",
  "about",
  "your",
  "have",
  "has",
  "had",
  "not",
  "but",
  "can",
  "will",
  "may",
  "should",
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

/**
 * Pure deterministic token-overlap retrieval adapter.
 *
 * Filters out any chunk whose provenance is not:
 * - legalClearance === "CLEARED"
 * - verificationStatus === "PUBLISHED"
 * - versionLifecycle === "CURRENT"
 * - non-expired relative to `options.now` (defaults to `new Date()`)
 *
 * Returns up to `options.topK` (default 5) ranked matches sorted deterministically.
 * Never imports or pulls `mockRetrieval.ts`.
 */
export function retrieveEligibleChunks(
  query: string,
  corpus: RetrievalResult[],
  options: RetrievalOptions = {}
): RetrievalResult[] {
  const topK = options.topK ?? DEFAULT_TOP_K;
  const now = options.now ?? new Date();

  if (!Array.isArray(corpus) || corpus.length === 0 || topK <= 0) {
    return [];
  }

  const queryTokens = new Set(tokenize(query || ""));
  if (queryTokens.size === 0) {
    return [];
  }

  const scored: { chunk: RetrievalResult; score: number; titleMatches: number }[] = [];

  for (const chunk of corpus) {
    if (!chunk || !isProvenanceEligible(chunk.provenance, now).eligible) {
      continue;
    }

    const titleTokens = new Set(
      tokenize(`${chunk.provenance.title || ""} ${chunk.provenance.chapter || ""}`)
    );
    const bodyTokens = new Set(tokenize(chunk.text || ""));

    let score = 0;
    let titleMatches = 0;

    for (const token of queryTokens) {
      const inTitle = titleTokens.has(token);
      const inBody = bodyTokens.has(token);
      if (inTitle || inBody) {
        score += 1;
        if (inTitle) {
          titleMatches += 1;
        }
      }
    }

    if (score > 0) {
      scored.push({ chunk, score, titleMatches });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.titleMatches !== a.titleMatches) return b.titleMatches - a.titleMatches;
    return a.chunk.chunkId.localeCompare(b.chunk.chunkId);
  });

  return scored.slice(0, topK).map((entry) => entry.chunk);
}
