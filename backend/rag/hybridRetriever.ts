import type { KnowledgeChunkRecord } from "./documentPipeline.ts";

export interface IndexedChunk extends KnowledgeChunkRecord {
  embedding?: number[];
  expiresAt?: string;
}

export interface HybridRetrievalOptions {
  topK?: number;
  subject?: string;
  topic?: string;
  queryEmbedding?: number[];
  minScore?: number;
  now?: Date;
  // Strictly false for production; tests may opt in to inspect unreviewed chunks.
  includeReviewRequired?: boolean;
}

export interface RankedChunk {
  chunk: IndexedChunk;
  score: number;
  lexicalScore: number;
  semanticScore: number;
}

export interface HybridRetrievalResponse {
  results: RankedChunk[];
  excludedCount: number;
  potentialConflict: boolean;
  conflictNote?: string;
}

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
  "what", "when", "where", "which", "how", "why", "into", "about", "been",
]);

function tokenize(text: string): string[] {
  return String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

function isChunkEligible(
  chunk: IndexedChunk,
  now: Date,
  includeReviewRequired: boolean
): boolean {
  if (chunk.legalClearance !== "CLEARED") return false;
  if (chunk.versionLifecycle !== "CURRENT") return false;

  const status = chunk.verificationStatus as string;
  if (status !== "PUBLISHED" && !(includeReviewRequired && status === "REVIEW_REQUIRED")) {
    return false;
  }

  if (chunk.expiresAt) {
    const exp = Date.parse(chunk.expiresAt);
    if (Number.isNaN(exp) || exp <= now.getTime()) return false;
  }

  return true;
}

/**
 * Pure hybrid retriever combining lexical token overlap + optional semantic
 * cosine similarity with strict governance filtering and conflict surfacing.
 */
export function retrieveHybrid(
  query: string,
  index: IndexedChunk[],
  options: HybridRetrievalOptions = {}
): HybridRetrievalResponse {
  const topK = options.topK ?? 5;
  const minScore = options.minScore ?? 0.05;
  const now = options.now ?? new Date();
  const includeReviewRequired = options.includeReviewRequired ?? false;

  const qTokens = tokenize(query);
  const qSet = new Set(qTokens);
  const ranked: RankedChunk[] = [];
  let excludedCount = 0;

  for (const chunk of index) {
    if (!isChunkEligible(chunk, now, includeReviewRequired)) {
      excludedCount++;
      continue;
    }

    if (
      options.subject &&
      chunk.subject &&
      chunk.subject.toLowerCase() !== options.subject.toLowerCase()
    ) {
      continue;
    }

    if (
      options.topic &&
      chunk.topic &&
      chunk.topic.toLowerCase() !== options.topic.toLowerCase()
    ) {
      continue;
    }

    const cTokens = tokenize(`${chunk.title} ${chunk.text}`);
    const cSet = new Set(cTokens);
    let hits = 0;
    for (const tok of qSet) {
      if (cSet.has(tok)) hits++;
    }
    const lexicalScore = qSet.size > 0 ? hits / qSet.size : 0;

    const hasVectors =
      Array.isArray(options.queryEmbedding) &&
      options.queryEmbedding.length > 0 &&
      Array.isArray(chunk.embedding) &&
      chunk.embedding.length === options.queryEmbedding.length;

    const semanticScore = hasVectors
      ? Math.max(0, cosineSimilarity(options.queryEmbedding!, chunk.embedding!))
      : 0;

    const score = hasVectors
      ? lexicalScore * 0.4 + semanticScore * 0.6
      : lexicalScore;

    if (score >= minScore) {
      ranked.push({ chunk, score, lexicalScore, semanticScore });
    }
  }

  ranked.sort((a, b) =>
    b.score !== a.score
      ? b.score - a.score
      : a.chunk.chunkId.localeCompare(b.chunk.chunkId)
  );

  const results = ranked.slice(0, Math.max(0, topK));

  // Lightweight conflict signal: multiple distinct sources/orgs with negation vs recommendation divergence
  const uniqueSources = new Set(results.map((r) => r.chunk.sourceId));
  let hasPro = false;
  let hasContra = false;
  for (const r of results) {
    const lower = r.chunk.text.toLowerCase();
    if (/\b(recommended|preferred|first-line|indicated)\b/.test(lower)) hasPro = true;
    if (/\b(not recommended|contraindicated|avoid|prohibited)\b/.test(lower)) hasContra = true;
  }
  const potentialConflict = uniqueSources.size >= 2 && hasPro && hasContra;

  return {
    results,
    excludedCount,
    potentialConflict,
    conflictNote: potentialConflict
      ? "Retrieved sources contain potentially conflicting guidance (recommended vs. contraindicated/avoid). Surface both perspectives with source dates."
      : undefined,
  };
}
