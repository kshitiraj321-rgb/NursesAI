import type { RetrievalResult } from "./contracts.ts";
import { isProvenanceEligible } from "./validation.ts";

export interface CorpusRejection {
  chunkId: string;
  reason: string;
}

export interface CorpusValidationReport {
  approved: RetrievalResult[];
  rejected: CorpusRejection[];
}

/**
 * Validates candidate retrieval chunks before they may be loaded into
 * `APPROVED_PRODUCTION_CORPUS`. Enforces legal clearance, publication status,
 * CURRENT lifecycle, valid non-expired `expiresAt`, and non-empty text/source.
 *
 * Never promotes AI_GENERATED or REVIEW_REQUIRED content.
 */
export function validateApprovedCorpus(
  candidates: RetrievalResult[],
  now: Date = new Date()
): CorpusValidationReport {
  const approved: RetrievalResult[] = [];
  const rejected: CorpusRejection[] = [];
  const seenIds = new Set<string>();

  for (const chunk of candidates) {
    if (!chunk || typeof chunk.chunkId !== "string" || !chunk.chunkId.trim()) {
      rejected.push({ chunkId: "<missing>", reason: "Missing chunkId" });
      continue;
    }

    if (seenIds.has(chunk.chunkId)) {
      rejected.push({ chunkId: chunk.chunkId, reason: "Duplicate chunkId" });
      continue;
    }

    if (typeof chunk.text !== "string" || !chunk.text.trim()) {
      rejected.push({ chunkId: chunk.chunkId, reason: "Empty chunk text" });
      continue;
    }

    const eligibility = isProvenanceEligible(chunk.provenance, now);
    if (!eligibility.eligible) {
      rejected.push({
        chunkId: chunk.chunkId,
        reason: eligibility.reason || "Ineligible provenance",
      });
      continue;
    }

    seenIds.add(chunk.chunkId);
    approved.push(chunk);
  }

  return { approved, rejected };
}
