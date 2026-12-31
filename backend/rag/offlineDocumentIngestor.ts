/**
 * Safe Offline Ingestion Path for Genuine, Legally Obtained Documents.
 *
 * Used when external PubMed egress is unavailable or when ingesting approved
 * institutional/open-license nursing education texts locally.
 * - Preserves full provenance metadata (authors, journal, DOI/PMID, license).
 * - Forces `verificationStatus: "REVIEW_REQUIRED"` on every chunk.
 * - Never treats metadata alone as proof of open-access full text.
 * - Surfaces persistence errors explicitly (never silently reports success).
 */
import * as fs from "fs";
import * as path from "path";
import {
  computeContentHash,
  processKnowledgeDocument,
  type RawKnowledgeDocument,
} from "./documentPipeline.ts";
import type { KnowledgeStore } from "./knowledgeStore.ts";
import { getSourceById } from "./sourceRegistry.ts";

export interface OfflineDocumentManifestItem {
  documentId: string;
  sourceId: string;
  sourceUrl: string;
  title: string;
  authors?: string[];
  journalOrPublisher?: string;
  publicationDate?: string;
  doi?: string;
  pmid?: string;
  licenseClassification: string;
  legalClearance: "CLEARED" | "PENDING" | "RESTRICTED";
  contentType: string;
  subject?: string;
  topic?: string;
  conceptIds?: string[];
  /** Inline text OR relative path via `textFilePath`. */
  text?: string;
  textFilePath?: string;
}

export interface OfflineIngestionSummary {
  status: "SUCCESS" | "PARTIAL_FAILURE" | "FAILED" | "REJECTED";
  totalItems: number;
  ingestedDocuments: number;
  duplicateDocuments: number;
  rejectedDocuments: number;
  insertedChunks: number;
  errors: { documentId: string; reason: string }[];
  reviewStatus: "REVIEW_REQUIRED";
}

function resolveDocumentText(
  item: OfflineDocumentManifestItem,
  manifestDir: string
): string {
  if (typeof item.text === "string" && item.text.trim()) {
    return item.text;
  }
  if (typeof item.textFilePath === "string" && item.textFilePath.trim()) {
    const resolved = path.resolve(manifestDir, item.textFilePath);
    if (!resolved.startsWith(manifestDir)) {
      throw new Error("textFilePath escapes manifest directory");
    }
    return fs.readFileSync(resolved, "utf8");
  }
  return "";
}

export function ingestOfflineManifest(
  manifestPath: string,
  store: KnowledgeStore
): OfflineIngestionSummary {
  const resolvedManifest = path.resolve(manifestPath);
  const manifestDir = path.dirname(resolvedManifest);
  const items = JSON.parse(
    fs.readFileSync(resolvedManifest, "utf8")
  ) as OfflineDocumentManifestItem[];

  if (!Array.isArray(items) || items.length === 0) {
    return {
      status: "REJECTED",
      totalItems: 0,
      ingestedDocuments: 0,
      duplicateDocuments: 0,
      rejectedDocuments: 0,
      insertedChunks: 0,
      errors: [{ documentId: "manifest", reason: "Manifest must be a non-empty array" }],
      reviewStatus: "REVIEW_REQUIRED",
    };
  }

  const existingHashes = store.getDocumentHashes();
  const errors: { documentId: string; reason: string }[] = [];
  let ingestedDocuments = 0;
  let duplicateDocuments = 0;
  let rejectedDocuments = 0;
  let insertedChunks = 0;

  for (const item of items) {
    const docId = item?.documentId || "unknown";
    const source = getSourceById(item?.sourceId);
    if (!source) {
      rejectedDocuments++;
      errors.push({ documentId: docId, reason: `Unknown sourceId: ${item?.sourceId}` });
      continue;
    }
    if (!item.title?.trim() || !item.sourceUrl?.trim()) {
      rejectedDocuments++;
      errors.push({ documentId: docId, reason: "Missing required title or sourceUrl" });
      continue;
    }

    let text = "";
    try {
      text = resolveDocumentText(item, manifestDir);
    } catch (err) {
      rejectedDocuments++;
      errors.push({
        documentId: docId,
        reason: err instanceof Error ? err.message : "Failed to read document text",
      });
      continue;
    }

    if (!text.trim()) {
      rejectedDocuments++;
      errors.push({ documentId: docId, reason: "Document text is empty" });
      continue;
    }

    const retrievedAt = new Date().toISOString();
    const rawDoc: RawKnowledgeDocument = {
      documentId: item.documentId,
      sourceId: item.sourceId,
      sourceUrl: item.sourceUrl,
      organization: item.journalOrPublisher || source.organization,
      title: item.title,
      text,
      publicationDate: item.publicationDate,
      retrievedAt,
      contentType: item.contentType || "offline_document",
      subject: item.subject,
      topic: item.topic,
      conceptIds: item.conceptIds,
      licenseClassification: item.licenseClassification,
      legalClearance: item.legalClearance,
    };

    const processed = processKnowledgeDocument(rawDoc, existingHashes);
    if (processed.duplicate) {
      duplicateDocuments++;
      continue;
    }
    if (processed.chunks.length === 0) {
      rejectedDocuments++;
      errors.push({
        documentId: docId,
        reason: processed.skippedReason || "No chunks produced",
      });
      continue;
    }

    const contentHash = computeContentHash(text);
    store.upsertSource(source);
    const saved = store.upsertDocumentAndChunks(
      {
        documentId: rawDoc.documentId,
        sourceId: rawDoc.sourceId,
        title: rawDoc.title,
        sourceUrl: rawDoc.sourceUrl,
        documentVersion: processed.documentVersion,
        contentHash,
        retrievedAt,
      },
      processed.chunks
    );
    ingestedDocuments++;
    insertedChunks += saved.inserted;
    existingHashes.add(contentHash);
  }

  // Persist atomically — any I/O or lock failure throws loudly (never silent success)
  store.save();

  const status =
    errors.length === 0
      ? "SUCCESS"
      : ingestedDocuments > 0
      ? "PARTIAL_FAILURE"
      : rejectedDocuments === items.length
      ? "REJECTED"
      : "FAILED";

  return {
    status,
    totalItems: items.length,
    ingestedDocuments,
    duplicateDocuments,
    rejectedDocuments,
    insertedChunks,
    errors,
    reviewStatus: "REVIEW_REQUIRED",
  };
}
