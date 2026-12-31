import * as crypto from "crypto";
import * as fs from "fs";
import * as path from "path";
import type { IndexedChunk } from "../rag/hybridRetriever.ts";
import type { GeneratedQuestionReviewItem } from "../norcet/generationPipeline.ts";
import {
  assertValidSha256ContentHash,
  type ClinicalReviewItem,
  type ReviewAuditEvent,
  type ReviewVersionSnapshot,
} from "./contracts.ts";
import {
  computeAuditEventHash,
  type ClinicalReviewStore,
  type ClinicalReviewTx,
  type ReviewQueueFilter,
} from "./reviewService.ts";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function matchesFilter(item: ClinicalReviewItem, filter?: ReviewQueueFilter): boolean {
  if (!filter) return true;
  if (filter.status && item.status !== filter.status) return false;
  if (filter.itemType && item.itemType !== filter.itemType) return false;
  if (typeof filter.hasConflict === "boolean" && item.hasConflict !== filter.hasConflict) {
    return false;
  }
  return true;
}

function makeCreatedAudit(item: ClinicalReviewItem, actorUid: string): ReviewAuditEvent {
  const base: Omit<ReviewAuditEvent, "eventHash"> = {
    eventId: `evt_${crypto.randomUUID()}`,
    itemId: item.itemId,
    action: "CREATED",
    actorUid,
    actorRoles: [],
    previousStatus: null,
    newStatus: "REVIEW_REQUIRED",
    itemVersion: 1,
    timestamp: item.createdAt,
    previousEventHash: "GENESIS",
  };
  return { ...base, eventHash: computeAuditEventHash(base) };
}

function makeCreatedSnapshot(item: ClinicalReviewItem, actorUid: string): ReviewVersionSnapshot {
  return {
    snapshotId: `ver_${item.itemId}_v1`,
    itemId: item.itemId,
    version: 1,
    status: "REVIEW_REQUIRED",
    published: false,
    contentHash: item.contentHash,
    actorUid,
    action: "CREATED",
    timestamp: item.createdAt,
  };
}

/**
 * Helper to enqueue an ingested RAG chunk into the review workflow without
 * ever promoting it beyond REVIEW_REQUIRED.
 */
export function buildReviewItemFromChunk(
  chunk: IndexedChunk,
  conflictInfo?: { hasConflict: boolean; conflictNote?: string; conflictingItemIds?: string[] }
): ClinicalReviewItem {
  assertValidSha256ContentHash(chunk.contentHash, `chunk:${chunk.chunkId}`);
  const now = new Date().toISOString();
  const hasValidUrl = /^https?:\/\//i.test(chunk.sourceUrl || "");
  return {
    itemId: `rev_chunk_${chunk.chunkId}`,
    itemType: "KNOWLEDGE_CHUNK",
    refId: chunk.chunkId,
    title: chunk.title,
    status: "REVIEW_REQUIRED",
    published: false,
    version: 1,
    contentHash: chunk.contentHash,
    citations: hasValidUrl
      ? [
          {
            sourceId: chunk.sourceId,
            title: chunk.title,
            sourceUrl: chunk.sourceUrl,
            organization: chunk.organization,
            publicationDate: chunk.publicationDate,
            documentVersion: chunk.documentVersion,
          },
        ]
      : [],
    evidence: {
      chunkId: chunk.chunkId,
      text: chunk.text,
      subject: chunk.subject,
      topic: chunk.topic,
      contentType: chunk.contentType,
      legalClearance: chunk.legalClearance,
    },
    hasConflict: conflictInfo?.hasConflict ?? false,
    conflictNote: conflictInfo?.conflictNote,
    conflictingItemIds: conflictInfo?.conflictingItemIds,
    notes: [],
    createdAt: chunk.retrievedAt || now,
    updatedAt: now,
  };
}

/**
 * Helper to enqueue an AI-generated NORCET question into the review workflow.
 * Always forces REVIEW_REQUIRED and published: false.
 */
export function buildReviewItemFromQuestion(
  entry: GeneratedQuestionReviewItem,
  evidenceCitations: { sourceId: string; title: string; sourceUrl: string; organization?: string }[]
): ClinicalReviewItem {
  const now = new Date().toISOString();
  const c = entry.candidate;
  const contentHash = crypto
    .createHash("sha256")
    .update(JSON.stringify({ questionText: c.questionText, options: c.options, answer: c.correctOptionIndex }), "utf8")
    .digest("hex");
  assertValidSha256ContentHash(contentHash, `question:${c.id}`);

  return {
    itemId: `rev_q_${c.id}`,
    itemType: "NORCET_QUESTION",
    refId: c.id,
    title: c.questionText.slice(0, 110),
    status: "REVIEW_REQUIRED",
    published: false,
    version: 1,
    contentHash,
    citations: evidenceCitations.map((cit) => ({ ...cit })),
    question: {
      stem: c.questionText,
      options: [...c.options],
      correctOptionIndex: c.correctOptionIndex,
      explanation: c.explanation,
      difficulty: c.difficulty,
      cognitiveLevel: c.cognitiveLevel,
      questionFormat: c.questionFormat,
      origin: "AI_GENERATED",
      legalClearance: "PENDING",
    },
    hasConflict: false,
    notes: [],
    createdAt: now,
    updatedAt: now,
  };
}

export interface SeedItemOptions {
  /**
   * When true, strictly reject non-64-hex SHA-256 `contentHash` values on
   * newly created/ingested review items. Defaults to false for backward
   * compatibility with legacy synthetic placeholder hashes in existing tests.
   */
  strictContentHash?: boolean;
}

export interface SeedableReviewStore extends ClinicalReviewStore {
  seedItem(
    item: ClinicalReviewItem,
    actorUid?: string,
    options?: SeedItemOptions
  ): Promise<boolean>;
}

/**
 * Thread/promise-serialized in-memory transactional store for unit & integration tests.
 */
export function createInMemoryReviewStore(): SeedableReviewStore {
  const items = new Map<string, ClinicalReviewItem>();
  const auditByItem = new Map<string, ReviewAuditEvent[]>();
  const versionsByItem = new Map<string, ReviewVersionSnapshot[]>();
  const idempotency = new Map<string, ClinicalReviewItem>();

  let chain = Promise.resolve();

  function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = chain.then(fn, fn);
    chain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  return {
    async seedItem(item, actorUid = "system-ingestion", options) {
      if (options?.strictContentHash) {
        assertValidSha256ContentHash(item.contentHash, item.itemId);
      }
      return runSerialized(async () => {
        if (items.has(item.itemId)) return false;
        const safe: ClinicalReviewItem = {
          ...clone(item),
          status: "REVIEW_REQUIRED",
          published: false,
          version: 1,
        };
        items.set(safe.itemId, safe);
        auditByItem.set(safe.itemId, [makeCreatedAudit(safe, actorUid)]);
        versionsByItem.set(safe.itemId, [makeCreatedSnapshot(safe, actorUid)]);
        return true;
      });
    },

    async runTransaction<T>(fn: (tx: ClinicalReviewTx) => Promise<T>): Promise<T> {
      return runSerialized(async () => {
        // Stage writes so failed transactions roll back atomically
        const stagedItems = new Map<string, ClinicalReviewItem>();
        const stagedAudit = new Map<string, ReviewAuditEvent[]>();
        const stagedVersions = new Map<string, ReviewVersionSnapshot[]>();
        const stagedIdempotency = new Map<string, ClinicalReviewItem>();

        const tx: ClinicalReviewTx = {
          async getItem(itemId) {
            const val = stagedItems.get(itemId) ?? items.get(itemId);
            return val ? clone(val) : undefined;
          },
          async saveItem(item) {
            stagedItems.set(item.itemId, clone(item));
          },
          async getAuditHistory(itemId) {
            const base = auditByItem.get(itemId) ?? [];
            const extra = stagedAudit.get(itemId) ?? [];
            return clone([...base, ...extra]);
          },
          async appendAuditEvent(event) {
            const list = stagedAudit.get(event.itemId) ?? [];
            list.push(clone(event));
            stagedAudit.set(event.itemId, list);
          },
          async saveVersionSnapshot(snapshot) {
            const list = stagedVersions.get(snapshot.itemId) ?? [];
            list.push(clone(snapshot));
            stagedVersions.set(snapshot.itemId, list);
          },
          async getVersionHistory(itemId) {
            const base = versionsByItem.get(itemId) ?? [];
            const extra = stagedVersions.get(itemId) ?? [];
            return clone([...base, ...extra]);
          },
          async getIdempotencyResult(key) {
            const val = stagedIdempotency.get(key) ?? idempotency.get(key);
            return val ? clone(val) : undefined;
          },
          async saveIdempotencyResult(key, item) {
            stagedIdempotency.set(key, clone(item));
          },
        };

        const result = await fn(tx);

        // Commit staged writes only if fn succeeded
        for (const [k, v] of stagedItems) items.set(k, v);
        for (const [k, list] of stagedAudit) {
          auditByItem.set(k, [...(auditByItem.get(k) ?? []), ...list]);
        }
        for (const [k, list] of stagedVersions) {
          versionsByItem.set(k, [...(versionsByItem.get(k) ?? []), ...list]);
        }
        for (const [k, v] of stagedIdempotency) idempotency.set(k, v);

        return result;
      });
    },

    async listItems(filter) {
      return [...items.values()]
        .filter((i) => matchesFilter(i, filter))
        .sort((a, b) => a.itemId.localeCompare(b.itemId))
        .map(clone);
    },
  };
}

interface ReviewStoreSnapshot {
  version: 1;
  updatedAt: string;
  items: Record<string, ClinicalReviewItem>;
  audit: Record<string, ReviewAuditEvent[]>;
  versions: Record<string, ReviewVersionSnapshot[]>;
  idempotency: Record<string, ClinicalReviewItem>;
}

/**
 * Atomic file-backed review store for local/offline staging persistence.
 */
export function createFileReviewStore(filePath: string): SeedableReviewStore {
  const resolved = path.resolve(filePath);

  function load(): ReviewStoreSnapshot {
    if (!fs.existsSync(resolved)) {
      return {
        version: 1,
        updatedAt: new Date().toISOString(),
        items: {},
        audit: {},
        versions: {},
        idempotency: {},
      };
    }
    const raw = fs.readFileSync(resolved, "utf8");
    return JSON.parse(raw) as ReviewStoreSnapshot;
  }

  function persist(snapshot: ReviewStoreSnapshot): void {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    snapshot.updatedAt = new Date().toISOString();
    const tmpPath = `${resolved}.${process.pid}.${crypto.randomUUID()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), "utf8");
    fs.renameSync(tmpPath, resolved);
  }

  let chain = Promise.resolve();
  function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = chain.then(fn, fn);
    chain = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  return {
    async seedItem(item, actorUid = "system-ingestion", options) {
      if (options?.strictContentHash) {
        assertValidSha256ContentHash(item.contentHash, item.itemId);
      }
      return runSerialized(async () => {
        const snap = load();
        if (snap.items[item.itemId]) return false;
        const safe: ClinicalReviewItem = {
          ...clone(item),
          status: "REVIEW_REQUIRED",
          published: false,
          version: 1,
        };
        snap.items[safe.itemId] = safe;
        snap.audit[safe.itemId] = [makeCreatedAudit(safe, actorUid)];
        snap.versions[safe.itemId] = [makeCreatedSnapshot(safe, actorUid)];
        persist(snap);
        return true;
      });
    },

    async runTransaction<T>(fn: (tx: ClinicalReviewTx) => Promise<T>): Promise<T> {
      return runSerialized(async () => {
        const snap = load();
        let dirty = false;

        const tx: ClinicalReviewTx = {
          async getItem(itemId) {
            return snap.items[itemId] ? clone(snap.items[itemId]) : undefined;
          },
          async saveItem(item) {
            snap.items[item.itemId] = clone(item);
            dirty = true;
          },
          async getAuditHistory(itemId) {
            return clone(snap.audit[itemId] ?? []);
          },
          async appendAuditEvent(event) {
            if (!snap.audit[event.itemId]) snap.audit[event.itemId] = [];
            snap.audit[event.itemId].push(clone(event));
            dirty = true;
          },
          async saveVersionSnapshot(snapshot) {
            if (!snap.versions[snapshot.itemId]) snap.versions[snapshot.itemId] = [];
            snap.versions[snapshot.itemId].push(clone(snapshot));
            dirty = true;
          },
          async getVersionHistory(itemId) {
            return clone(snap.versions[itemId] ?? []);
          },
          async getIdempotencyResult(key) {
            return snap.idempotency[key] ? clone(snap.idempotency[key]) : undefined;
          },
          async saveIdempotencyResult(key, item) {
            snap.idempotency[key] = clone(item);
            dirty = true;
          },
        };

        const result = await fn(tx);
        if (dirty) persist(snap);
        return result;
      });
    },

    async listItems(filter) {
      const snap = load();
      return Object.values(snap.items)
        .filter((i) => matchesFilter(i, filter))
        .sort((a, b) => a.itemId.localeCompare(b.itemId))
        .map(clone);
    },
  };
}

/**
 * Minimal Firestore Admin SDK interface for server-only review persistence.
 */
export interface ReviewFirestoreDocRef {
  get(): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  collection?(subpath: string): ReviewFirestoreCollectionLike;
}

export interface ReviewFirestoreTxLike {
  get(ref: ReviewFirestoreDocRef): Promise<{ exists: boolean; data(): Record<string, unknown> | undefined }>;
  set(ref: ReviewFirestoreDocRef, data: Record<string, unknown>, options?: { merge?: boolean }): void;
}

export interface ReviewFirestoreCollectionLike {
  doc(id: string): ReviewFirestoreDocRef;
  get(): Promise<{ docs: { id?: string; data(): Record<string, unknown> }[] }>;
}

export interface ReviewFirestoreLike {
  collection(path: string): ReviewFirestoreCollectionLike;
  runTransaction<T>(fn: (tx: ReviewFirestoreTxLike) => Promise<T>): Promise<T>;
}

export const REVIEW_COLLECTIONS = {
  items: "clinicalReviewItems",
  audit: "clinicalReviewAudit",
  versions: "clinicalReviewVersions",
  idempotency: "clinicalReviewIdempotency",
  auditSubcollection: "auditEvents",
  versionsSubcollection: "versions",
} as const;

function padSeq(seq: number): string {
  return String(seq).padStart(8, "0");
}

async function readSubcollectionInTx(
  ftx: ReviewFirestoreTxLike,
  col: ReviewFirestoreCollectionLike
): Promise<{ docs: { id?: string; data(): Record<string, unknown> }[] }> {
  // Real Firebase Admin SDK Firestore.Transaction supports get(Query) alongside
  // get(DocumentReference). Prefer transactional query reads so subcollections
  // participate in the transaction snapshot; fall back to col.get() only for
  // minimal test doubles that lack query-read support.
  if (typeof ftx.get === "function") {
    try {
      const snap = await (
        ftx.get as unknown as (query: ReviewFirestoreCollectionLike) => Promise<unknown>
      )(col);
      if (snap && typeof snap === "object" && Array.isArray((snap as { docs?: unknown }).docs)) {
        return snap as { docs: { id?: string; data(): Record<string, unknown> }[] };
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/read.*before.*write|all reads/i.test(msg)) {
        throw err;
      }
      if (/not supported|unsupported|document reference/i.test(msg)) {
        return col.get();
      }
      throw err;
    }
  }
  return col.get();
}

/**
 * Transactional Firestore adapter for staging/production multi-instance deployments.
 *
 * B-005 subcollection storage layout:
 * - New audit events: `clinicalReviewItems/{itemId}/auditEvents/{paddedSeq}`
 *   + updates `lastEventSeq` / `lastEventHash` on `clinicalReviewItems/{itemId}`
 * - New version snapshots: `clinicalReviewItems/{itemId}/versions/{paddedVersion}`
 * - Backward-compatible fallback reads: if a subcollection is empty, falls back
 *   to legacy `clinicalReviewAudit/{itemId}` or `clinicalReviewVersions/{itemId}`.
 *
 * Security model: collections are strictly server-only via Firebase Admin SDK;
 * all client reads/writes are blocked by default-deny in `firestore.rules`.
 */
export function createFirestoreReviewStore(db: ReviewFirestoreLike): ClinicalReviewStore {
  const itemsCol = () => db.collection(REVIEW_COLLECTIONS.items);
  const auditCol = () => db.collection(REVIEW_COLLECTIONS.audit);
  const versionsCol = () => db.collection(REVIEW_COLLECTIONS.versions);
  const idempotencyCol = () => db.collection(REVIEW_COLLECTIONS.idempotency);

  const subCol = (itemId: string, subpath: string): ReviewFirestoreCollectionLike => {
    const parentRef = itemsCol().doc(itemId);
    if (typeof parentRef.collection === "function") {
      return parentRef.collection(subpath);
    }
    return db.collection(`${REVIEW_COLLECTIONS.items}/${itemId}/${subpath}`);
  };

  return {
    async runTransaction<T>(fn: (tx: ClinicalReviewTx) => Promise<T>): Promise<T> {
      return db.runTransaction(async (ftx) => {
        // Cache read results so append/snapshot writes NEVER issue ftx.get after ftx.set
        // (required by real Firebase Admin SDK Firestore transactions).
        const auditCache = new Map<string, ReviewAuditEvent[]>();
        const versionCache = new Map<string, ReviewVersionSnapshot[]>();
        const auditNeedsBackfill = new Set<string>();
        const versionNeedsBackfill = new Set<string>();

        const tx: ClinicalReviewTx = {
          async getItem(itemId) {
            const snap = await ftx.get(itemsCol().doc(itemId));
            return snap.exists ? (snap.data() as unknown as ClinicalReviewItem) : undefined;
          },
          async saveItem(item) {
            ftx.set(itemsCol().doc(item.itemId), { ...item } as Record<string, unknown>);
          },
          async getAuditHistory(itemId) {
            if (auditCache.has(itemId)) return [...auditCache.get(itemId)!];
            // Read B-005 subcollection first inside the transaction when supported
            const subSnap = await readSubcollectionInTx(
              ftx,
              subCol(itemId, REVIEW_COLLECTIONS.auditSubcollection)
            );
            let list: ReviewAuditEvent[];
            if (subSnap.docs.length > 0) {
              list = subSnap.docs
                .map((d) => ({ id: d.id, data: d.data() as unknown as ReviewAuditEvent }))
                .sort((a, b) => (a.id ?? "").localeCompare(b.id ?? "") || a.data.itemVersion - b.data.itemVersion || a.data.timestamp.localeCompare(b.data.timestamp))
                .map((entry) => entry.data);
            } else {
              // Backward-compatible fallback to legacy single-doc array
              const legacySnap = await ftx.get(auditCol().doc(itemId));
              const events = legacySnap.data()?.events;
              list = Array.isArray(events) ? (events as ReviewAuditEvent[]) : [];
              if (list.length > 0) {
                auditNeedsBackfill.add(itemId);
              }
            }
            auditCache.set(itemId, list);
            return [...list];
          },
          async appendAuditEvent(event) {
            const prev = auditCache.get(event.itemId);
            if (!prev) {
              throw new Error(
                `Firestore tx invariant violation: getAuditHistory(${event.itemId}) must be read before appendAuditEvent`
              );
            }
            // Backfill legacy single-doc audit events into the subcollection before appending
            // so the first post-migration write never orphans earlier hash-chained events.
            if (auditNeedsBackfill.has(event.itemId)) {
              for (let i = 0; i < prev.length; i += 1) {
                ftx.set(
                  subCol(event.itemId, REVIEW_COLLECTIONS.auditSubcollection).doc(padSeq(i + 1)),
                  { ...prev[i] } as Record<string, unknown>
                );
              }
              auditNeedsBackfill.delete(event.itemId);
            }
            const nextSeq = prev.length + 1;
            const next = [...prev, { ...event }];
            auditCache.set(event.itemId, next);
            ftx.set(
              subCol(event.itemId, REVIEW_COLLECTIONS.auditSubcollection).doc(padSeq(nextSeq)),
              { ...event } as Record<string, unknown>
            );
            ftx.set(
              itemsCol().doc(event.itemId),
              { lastEventSeq: nextSeq, lastEventHash: event.eventHash },
              { merge: true }
            );
          },
          async getVersionHistory(itemId) {
            if (versionCache.has(itemId)) return [...versionCache.get(itemId)!];
            // Read B-005 subcollection first inside the transaction when supported
            const subSnap = await readSubcollectionInTx(
              ftx,
              subCol(itemId, REVIEW_COLLECTIONS.versionsSubcollection)
            );
            let list: ReviewVersionSnapshot[];
            if (subSnap.docs.length > 0) {
              list = subSnap.docs
                .map((d) => ({ id: d.id, data: d.data() as unknown as ReviewVersionSnapshot }))
                .sort((a, b) => (a.id ?? "").localeCompare(b.id ?? "") || a.data.version - b.data.version)
                .map((entry) => entry.data);
            } else {
              // Backward-compatible fallback to legacy single-doc array
              const legacySnap = await ftx.get(versionsCol().doc(itemId));
              const snapshots = legacySnap.data()?.snapshots;
              list = Array.isArray(snapshots) ? (snapshots as ReviewVersionSnapshot[]) : [];
              if (list.length > 0) {
                versionNeedsBackfill.add(itemId);
              }
            }
            versionCache.set(itemId, list);
            return [...list];
          },
          async saveVersionSnapshot(snapshot) {
            const prev = versionCache.get(snapshot.itemId);
            if (!prev) {
              throw new Error(
                `Firestore tx invariant violation: getVersionHistory(${snapshot.itemId}) must be read before saveVersionSnapshot`
              );
            }
            // Backfill legacy single-doc version snapshots so v1 remains readable after migration.
            if (versionNeedsBackfill.has(snapshot.itemId)) {
              for (const legacySnapshot of prev) {
                ftx.set(
                  subCol(snapshot.itemId, REVIEW_COLLECTIONS.versionsSubcollection).doc(padSeq(legacySnapshot.version)),
                  { ...legacySnapshot } as Record<string, unknown>
                );
              }
              versionNeedsBackfill.delete(snapshot.itemId);
            }
            const next = [...prev, { ...snapshot }];
            versionCache.set(snapshot.itemId, next);
            ftx.set(
              subCol(snapshot.itemId, REVIEW_COLLECTIONS.versionsSubcollection).doc(padSeq(snapshot.version)),
              { ...snapshot } as Record<string, unknown>
            );
          },
          async getIdempotencyResult(key) {
            const snap = await ftx.get(idempotencyCol().doc(key));
            return snap.exists ? (snap.data()?.item as ClinicalReviewItem | undefined) : undefined;
          },
          async saveIdempotencyResult(key, item) {
            ftx.set(idempotencyCol().doc(key), { item: { ...item }, at: new Date().toISOString() });
          },
        };
        return fn(tx);
      });
    },

    async listItems(filter) {
      const snap = await itemsCol().get();
      return snap.docs
        .map((d) => d.data() as unknown as ClinicalReviewItem)
        .filter((i) => matchesFilter(i, filter))
        .sort((a, b) => a.itemId.localeCompare(b.itemId));
    },
  };
}
