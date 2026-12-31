import type { KnowledgeChunkRecord } from "./documentPipeline.ts";
import type { AuthoritativeSource } from "./sourceRegistry.ts";
import type { IndexedChunk } from "./hybridRetriever.ts";
import type { KnowledgeDocumentRecord } from "./knowledgeStore.ts";

/**
 * Minimal Firestore-compatible subset (satisfied by `firebase-admin`'s
 * `Firestore` instance and lightweight test doubles).
 */
export interface FirestoreDocRef {
  get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
}

export interface FirestoreTransactionLike {
  get(ref: FirestoreDocRef): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  set(ref: FirestoreDocRef, data: Record<string, unknown>, options?: { merge?: boolean }): void;
}

export interface FirestoreCollectionLike {
  doc(id: string): FirestoreDocRef;
  get(): Promise<{ docs: { data(): Record<string, unknown> }[] }>;
}

export interface FirestoreLike {
  collection(path: string): FirestoreCollectionLike;
  runTransaction<T>(fn: (tx: FirestoreTransactionLike) => Promise<T>): Promise<T>;
}

export interface AsyncKnowledgeStore {
  upsertSource(source: AuthoritativeSource): Promise<void>;
  upsertDocumentAndChunks(
    docMeta: Omit<KnowledgeDocumentRecord, "chunkIds">,
    chunks: KnowledgeChunkRecord[]
  ): Promise<{ inserted: number; skippedDuplicate: boolean }>;
  getDocumentHashes(): Promise<Set<string>>;
  getAllChunks(): Promise<IndexedChunk[]>;
  getStats(): Promise<{ sources: number; documents: number; chunks: number }>;
}

export const RAG_COLLECTIONS = {
  sources: "ragSources",
  documents: "ragDocuments",
  chunks: "ragChunks",
} as const;

/**
 * Transactional Firestore-backed Knowledge Store adapter for multi-instance
 * staging/production backend deployments.
 *
 * Security model: collections (`ragSources`, `ragDocuments`, `ragChunks`) are
 * strictly server-only via Firebase Admin SDK. Client reads/writes are blocked
 * by default-deny in `firestore.rules` (`match /{document=**}`).
 */
export function createFirestoreKnowledgeStore(db: FirestoreLike): AsyncKnowledgeStore {
  const sourcesCol = () => db.collection(RAG_COLLECTIONS.sources);
  const documentsCol = () => db.collection(RAG_COLLECTIONS.documents);
  const chunksCol = () => db.collection(RAG_COLLECTIONS.chunks);

  return {
    async upsertSource(source) {
      await db.runTransaction(async (tx) => {
        tx.set(sourcesCol().doc(source.sourceId), { ...source }, { merge: true });
      });
    },

    async upsertDocumentAndChunks(docMeta, chunks) {
      return db.runTransaction(async (tx) => {
        const docRef = documentsCol().doc(docMeta.documentId);
        const existingSnap = await tx.get(docRef);
        const existing = existingSnap.exists
          ? (existingSnap.data() as Partial<KnowledgeDocumentRecord>)
          : undefined;

        if (existing && existing.contentHash === docMeta.contentHash) {
          return { inserted: 0, skippedDuplicate: true };
        }

        // Execute ALL reads before ANY writes (required by real Firestore transactions)
        const oldChunkRefs =
          existing?.chunkIds && Array.isArray(existing.chunkIds)
            ? existing.chunkIds.map((oldId) => chunksCol().doc(oldId))
            : [];
        const oldChunkSnaps = await Promise.all(
          oldChunkRefs.map((ref) => tx.get(ref))
        );

        // Mark prior chunks SUPERSEDED atomically within the same transaction
        for (let i = 0; i < oldChunkRefs.length; i++) {
          if (oldChunkSnaps[i].exists) {
            tx.set(oldChunkRefs[i], { versionLifecycle: "SUPERSEDED" }, { merge: true });
          }
        }

        const chunkIds: string[] = [];
        for (const chunk of chunks) {
          tx.set(chunksCol().doc(chunk.chunkId), { ...chunk });
          chunkIds.push(chunk.chunkId);
        }

        tx.set(docRef, { ...docMeta, chunkIds });
        return { inserted: chunks.length, skippedDuplicate: false };
      });
    },

    async getDocumentHashes() {
      const snap = await documentsCol().get();
      const set = new Set<string>();
      for (const doc of snap.docs) {
        const data = doc.data();
        if (typeof data?.contentHash === "string") set.add(data.contentHash);
      }
      return set;
    },

    async getAllChunks() {
      const snap = await chunksCol().get();
      return snap.docs.map((doc) => doc.data() as unknown as IndexedChunk);
    },

    async getStats() {
      const [s, d, c] = await Promise.all([
        sourcesCol().get(),
        documentsCol().get(),
        chunksCol().get(),
      ]);
      return {
        sources: s.docs.length,
        documents: d.docs.length,
        chunks: c.docs.length,
      };
    },
  };
}
