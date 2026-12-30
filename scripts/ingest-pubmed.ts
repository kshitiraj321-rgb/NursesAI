/**
 * End-to-end PubMed E-utilities ingestion runner:
 *   sourceRegistry -> pubmedAdapter -> documentPipeline -> knowledgeStore
 *
 * Stores all newly ingested chunks strictly as `REVIEW_REQUIRED`.
 * Never auto-publishes clinical content.
 *
 * Exit codes:
 *   0 — SUCCESS (or EMPTY_SOURCE when --fail-on-empty is not set)
 *   2 — INACCESSIBLE_SOURCE (network/DNS/timeout/HTTP 5xx/429)
 *   3 — REJECTED (SSRF/registry/header/empty query)
 *   4 — EMPTY_SOURCE when --fail-on-empty is specified
 *   1 — Unexpected error (e.g. corrupted KnowledgeStore JSON)
 *
 * Usage (staging/host with outbound HTTPS):
 *   node --experimental-strip-types scripts/ingest-pubmed.ts "nursing hand hygiene"
 */
import { fetchPubMedArticles } from "../backend/rag/pubmedAdapter.ts";
import { computeContentHash, processKnowledgeDocument } from "../backend/rag/documentPipeline.ts";
import { createFileKnowledgeStore } from "../backend/rag/knowledgeStore.ts";
import { getSourceById } from "../backend/rag/sourceRegistry.ts";

const args = process.argv.slice(2);
const failOnEmpty = args.includes("--fail-on-empty");
const positional = args.filter((a) => !a.startsWith("--"));
const query = positional[0] ?? "nursing infection control hand hygiene";
const storePath = process.env.KNOWLEDGE_STORE_PATH || "./data/rag/knowledge-store.json";
const maxRetries = Number(process.env.PUBMED_MAX_RETRIES ?? 2);
const timeoutMs = Number(process.env.PUBMED_TIMEOUT_MS ?? 10_000);

function safeErrorText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  // Never leak accidental token/key substrings in CLI logs
  return msg.replace(/(api_key|token|secret|authorization)=[^\s&]+/gi, "$1=[REDACTED]");
}

async function main(): Promise<number> {
  const startedAt = new Date().toISOString();
  const store = createFileKnowledgeStore(storePath);
  const source = getSourceById("SRC_NCBI_PUBMED");
  if (source) {
    store.upsertSource(source);
  }

  const result = await fetchPubMedArticles(query, {
    maxResults: 3,
    maxRetries: Number.isFinite(maxRetries) ? maxRetries : 2,
    timeoutMs: Number.isFinite(timeoutMs) ? timeoutMs : 10_000,
  });

  console.log(
    JSON.stringify(
      {
        startedAt,
        completedAt: new Date().toISOString(),
        sourceId: result.sourceId,
        status: result.status,
        query: result.query,
        attempts: result.attempts,
        fetchedDocuments: result.documents.length,
        reviewStatus: "REVIEW_REQUIRED",
        error: result.error ? safeErrorText(result.error) : null,
      },
      null,
      2
    )
  );

  if (result.status === "INACCESSIBLE_SOURCE") return 2;
  if (result.status === "REJECTED") return 3;
  if (result.status === "EMPTY_SOURCE") return failOnEmpty ? 4 : 0;

  const existingHashes = store.getDocumentHashes();
  let insertedChunks = 0;
  let duplicates = 0;

  for (const doc of result.documents) {
    const processed = processKnowledgeDocument(doc, existingHashes);
    if (processed.duplicate) {
      duplicates++;
      continue;
    }
    const contentHash = computeContentHash(doc.text);
    const saved = store.upsertDocumentAndChunks(
      {
        documentId: doc.documentId,
        sourceId: doc.sourceId,
        title: doc.title,
        sourceUrl: doc.sourceUrl,
        documentVersion: processed.documentVersion,
        contentHash,
        retrievedAt: doc.retrievedAt,
      },
      processed.chunks
    );
    insertedChunks += saved.inserted;
    existingHashes.add(contentHash);
  }

  store.save();
  console.log(
    JSON.stringify(
      {
        persisted: true,
        insertedChunks,
        duplicates,
        stats: store.getStats(),
      },
      null,
      2
    )
  );
  return 0;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err) => {
    console.error(
      JSON.stringify({ status: "ERROR", error: safeErrorText(err) }, null, 2)
    );
    process.exitCode = 1;
  });
