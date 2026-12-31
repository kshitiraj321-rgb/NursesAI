import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { createFileKnowledgeStore } from "../backend/rag/knowledgeStore";
import type { KnowledgeChunkRecord } from "../backend/rag/documentPipeline";
import {
  assertValidSha256ContentHash,
  isValidSha256Hex,
  ReviewWorkflowError,
  type ClinicalReviewItem,
  type ReviewerIdentity,
} from "../backend/review/contracts";
import { createClinicalReviewService } from "../backend/review/reviewService";
import {
  buildReviewItemFromChunk,
  createFileReviewStore,
  createFirestoreReviewStore,
  createInMemoryReviewStore,
  REVIEW_COLLECTIONS,
  type ReviewFirestoreCollectionLike,
  type ReviewFirestoreDocRef,
  type ReviewFirestoreLike,
  type ReviewFirestoreTxLike,
} from "../backend/review/reviewStore";

jest.mock("fs", () => {
  const actual = jest.requireActual<typeof import("fs")>("fs");
  return {
    ...actual,
    openSync: jest.fn((...args: Parameters<typeof actual.openSync>) =>
      actual.openSync(...args)
    ),
    renameSync: jest.fn((...args: Parameters<typeof actual.renameSync>) =>
      actual.renameSync(...args)
    ),
  };
});

const ADMIN: ReviewerIdentity = { uid: "u-admin", roles: ["ADMIN"] };
const CLINICAL_REVIEWER: ReviewerIdentity = {
  uid: "u-clin",
  roles: ["CLINICAL_REVIEWER"],
};

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

function makeChunk(chunkId: string, docId: string, text: string): KnowledgeChunkRecord {
  return {
    chunkId,
    documentId: docId,
    sourceId: "pubmed",
    sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/123456/",
    organization: "NCBI PubMed",
    title: `Title for ${docId}`,
    text,
    retrievedAt: "2026-12-31T10:00:00.000Z",
    documentVersion: "v1",
    contentType: "guideline",
    licenseClassification: "public",
    legalClearance: "CLEARED",
    verificationStatus: "REVIEW_REQUIRED",
    versionLifecycle: "CURRENT",
    chunkIndex: 0,
    totalChunks: 1,
    contentHash: sha256(text),
  };
}

function makeHashedReviewItem(overrides: Partial<ClinicalReviewItem> = {}): ClinicalReviewItem {
  const text = "Early antimicrobial therapy improves survival in septic shock.";
  const now = "2026-12-31T10:00:00.000Z";
  return {
    itemId: "rev_strict_1",
    itemType: "KNOWLEDGE_CHUNK",
    refId: "chunk_strict_1",
    title: "Sepsis guideline",
    status: "REVIEW_REQUIRED",
    published: false,
    version: 1,
    contentHash: sha256(text),
    citations: [
      {
        sourceId: "pubmed",
        title: "Sepsis guideline",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/123456/",
      },
    ],
    evidence: {
      chunkId: "chunk_strict_1",
      text,
      legalClearance: "CLEARED",
    },
    hasConflict: false,
    notes: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeTrackingFirestoreDouble(options: { rejectQueryInTx?: boolean } = {}) {
  const cols = new Map<string, Map<string, Record<string, unknown>>>();
  const txGetCalls: { kind: "doc" | "query"; path: string }[] = [];
  const colGetCalls: string[] = [];

  const getCol = (name: string) => {
    if (!cols.has(name)) cols.set(name, new Map());
    return cols.get(name)!;
  };

  const makeRef = (colPath: string, id: string): ReviewFirestoreDocRef =>
    Object.assign(
      {
        async get() {
          const data = getCol(colPath).get(id);
          return {
            exists: data !== undefined,
            data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined),
          };
        },
        collection(subpath: string): ReviewFirestoreCollectionLike {
          return colImpl(`${colPath}/${id}/${subpath}`);
        },
      },
      { _col: colPath, _id: id, _kind: "doc" as const }
    );

  const readColDocs = (colPath: string) => ({
    docs: [...getCol(colPath).entries()].map(([id, d]) => ({
      id,
      data: () => JSON.parse(JSON.stringify(d)) as Record<string, unknown>,
    })),
  });

  const colImpl = (colPath: string): ReviewFirestoreCollectionLike =>
    Object.assign(
      {
        doc: (id: string) => makeRef(colPath, id),
        async get() {
          colGetCalls.push(colPath);
          return readColDocs(colPath);
        },
      },
      { _col: colPath, _kind: "query" as const }
    );

  let chain = Promise.resolve();
  const db: ReviewFirestoreLike = {
    collection: colImpl,
    async runTransaction<T>(fn: (tx: ReviewFirestoreTxLike) => Promise<T>): Promise<T> {
      const next = chain.then(async () => {
        const pending: { col: string; id: string; data: Record<string, unknown>; merge?: boolean }[] = [];
        let hasWritten = false;
        const tx: ReviewFirestoreTxLike = {
          async get(ref) {
            if (hasWritten) {
              throw new Error(
                "Firestore transactions require all reads to be executed before all writes."
              );
            }
            const meta = ref as unknown as { _col: string; _id?: string; _kind?: "doc" | "query" };
            if (meta._kind === "query") {
              if (options.rejectQueryInTx) {
                throw new Error("Unsupported argument: expected a document reference.");
              }
              txGetCalls.push({ kind: "query", path: meta._col });
              return readColDocs(meta._col) as unknown as {
                exists: boolean;
                data(): Record<string, unknown> | undefined;
              };
            }
            txGetCalls.push({ kind: "doc", path: `${meta._col}/${meta._id}` });
            return ref.get();
          },
          set(ref, data, opts) {
            hasWritten = true;
            const meta = ref as unknown as { _col: string; _id: string };
            pending.push({ col: meta._col, id: meta._id, data, merge: opts?.merge });
          },
        };
        const result = await fn(tx);
        for (const p of pending) {
          const map = getCol(p.col);
          if (p.merge && map.has(p.id)) {
            map.set(p.id, { ...map.get(p.id)!, ...JSON.parse(JSON.stringify(p.data)) });
          } else {
            map.set(p.id, JSON.parse(JSON.stringify(p.data)));
          }
        }
        return result;
      });
      chain = next.then(() => undefined, () => undefined);
      return next;
    },
  };

  return { db, cols, txGetCalls, colGetCalls };
}

describe("TD-RAG-LOCK-01: knowledgeStore.promoteChunk locking & atomicity", () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nurseai-ks-lock-"));
  });

  afterEach(() => {
    const actualFs = jest.requireActual<typeof import("fs")>("fs");
    (fs.openSync as jest.Mock).mockImplementation((...args: Parameters<typeof actualFs.openSync>) =>
      actualFs.openSync(...args)
    );
    (fs.renameSync as jest.Mock).mockImplementation((...args: Parameters<typeof actualFs.renameSync>) =>
      actualFs.renameSync(...args)
    );
    (fs.openSync as jest.Mock).mockClear();
    (fs.renameSync as jest.Mock).mockClear();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  test("promoteChunk acquires lockfile, writes .bak backup, persists PUBLISHED, and releases lock", () => {
    const storeFile = path.join(tmpDir, "knowledge-store.json");
    const lockFile = `${storeFile}.lock`;
    const bakFile = `${storeFile}.bak`;

    const ks = createFileKnowledgeStore(storeFile);
    const chunk = makeChunk("c_lock_1", "doc_1", "Clinical sepsis guidance.");
    ks.upsertDocumentAndChunks(
      {
        documentId: "doc_1",
        sourceId: "pubmed",
        title: "Sepsis doc",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/123456/",
        documentVersion: "v1",
        contentHash: sha256("doc_1"),
        retrievedAt: "2026-12-31T10:00:00.000Z",
      },
      [chunk]
    );
    ks.save();

    const openSyncMock = fs.openSync as jest.Mock;
    openSyncMock.mockClear();
    const promoted = ks.promoteChunk("c_lock_1", "PUBLISHED");

    expect(promoted).not.toBeNull();
    expect(promoted?.verificationStatus).toBe("PUBLISHED");
    expect(openSyncMock).toHaveBeenCalledWith(lockFile, "wx");
    expect(fs.existsSync(lockFile)).toBe(false);
    expect(fs.existsSync(bakFile)).toBe(true);

    // Persisted on disk and updated in memory
    const reloaded = createFileKnowledgeStore(storeFile);
    expect(reloaded.getAllChunks().find((c) => c.chunkId === "c_lock_1")?.verificationStatus).toBe(
      "PUBLISHED"
    );
    expect(ks.getAllChunks().find((c) => c.chunkId === "c_lock_1")?.verificationStatus).toBe(
      "PUBLISHED"
    );

    // Missing chunk returns null cleanly
    expect(ks.promoteChunk("does_not_exist", "PUBLISHED")).toBeNull();
  });

  test("promoteChunk leaves in-memory state untouched if renameSync fails and cleans up temp file", () => {
    const storeFile = path.join(tmpDir, "knowledge-store.json");
    const ks = createFileKnowledgeStore(storeFile);
    const chunk = makeChunk("c_fail_1", "doc_fail", "Keep me REVIEW_REQUIRED on disk error.");
    ks.upsertDocumentAndChunks(
      {
        documentId: "doc_fail",
        sourceId: "pubmed",
        title: "Fail doc",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/123456/",
        documentVersion: "v1",
        contentHash: sha256("doc_fail"),
        retrievedAt: "2026-12-31T10:00:00.000Z",
      },
      [chunk]
    );
    ks.save();

    (fs.renameSync as jest.Mock).mockImplementationOnce(() => {
      throw new Error("Simulated EXDEV rename failure");
    });

    expect(() => ks.promoteChunk("c_fail_1", "PUBLISHED")).toThrow("Simulated EXDEV rename failure");

    // In-memory state must remain REVIEW_REQUIRED
    expect(ks.getAllChunks().find((c) => c.chunkId === "c_fail_1")?.verificationStatus).toBe(
      "REVIEW_REQUIRED"
    );
    // Lockfile released and no leftover .tmp files
    expect(fs.existsSync(`${storeFile}.lock`)).toBe(false);
    const leftovers = fs.readdirSync(tmpDir).filter((f) => f.endsWith(".tmp"));
    expect(leftovers).toHaveLength(0);
    // Disk remains REVIEW_REQUIRED
    const reloaded = createFileKnowledgeStore(storeFile);
    expect(reloaded.getAllChunks().find((c) => c.chunkId === "c_fail_1")?.verificationStatus).toBe(
      "REVIEW_REQUIRED"
    );
  });

  test("concurrent save() and promoteChunk() serialize cleanly without losing the promotion", async () => {
    const storeFile = path.join(tmpDir, "knowledge-store.json");
    const writerA = createFileKnowledgeStore(storeFile);
    const c1 = makeChunk("c_conc_1", "doc_conc_1", "First chunk awaiting promotion.");
    writerA.upsertDocumentAndChunks(
      {
        documentId: "doc_conc_1",
        sourceId: "pubmed",
        title: "Doc 1",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/1/",
        documentVersion: "v1",
        contentHash: sha256("doc_conc_1"),
        retrievedAt: "2026-12-31T10:00:00.000Z",
      },
      [c1]
    );
    writerA.save();

    // Separate instance simulating concurrent ingestion save() while server promotes c_conc_1
    const writerB = createFileKnowledgeStore(storeFile);
    const c2 = makeChunk("c_conc_2", "doc_conc_2", "Second concurrent ingested chunk.");
    writerB.upsertDocumentAndChunks(
      {
        documentId: "doc_conc_2",
        sourceId: "pubmed",
        title: "Doc 2",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/2/",
        documentVersion: "v1",
        contentHash: sha256("doc_conc_2"),
        retrievedAt: "2026-12-31T10:01:00.000Z",
      },
      [c2]
    );

    await Promise.all([
      Promise.resolve().then(() => writerB.save()),
      Promise.resolve().then(() => writerA.promoteChunk("c_conc_1", "PUBLISHED")),
    ]);

    const finalStore = createFileKnowledgeStore(storeFile);
    const byId = new Map(finalStore.getAllChunks().map((c) => [c.chunkId, c]));
    expect(byId.get("c_conc_1")?.verificationStatus).toBe("PUBLISHED");
    expect(byId.get("c_conc_2")?.verificationStatus).toBe("REVIEW_REQUIRED");
  });
});

describe("TD-M3-TX-01: Firestore transactional subcollection reads & B-005 legacy backfill", () => {
  test("getAuditHistory and getVersionHistory use ftx.get(query) when supported", async () => {
    const { db, txGetCalls, colGetCalls } = makeTrackingFirestoreDouble();
    const store = createFirestoreReviewStore(db);
    await store.runTransaction(async (tx) => {
      await tx.saveItem(makeHashedReviewItem({ itemId: "rev_tx_q" }));
    });
    const service = createClinicalReviewService(store);
    const v2 = await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_tx_q",
      expectedVersion: 1,
    });
    txGetCalls.length = 0;
    colGetCalls.length = 0;

    const detail = await service.getItemDetail(ADMIN, "rev_tx_q");
    expect(detail.item.version).toBe(v2.version);
    expect(detail.auditHistory).toHaveLength(1);
    expect(detail.versionHistory).toHaveLength(1);

    const queryPaths = txGetCalls.filter((c) => c.kind === "query").map((c) => c.path);
    expect(queryPaths).toContain(
      `${REVIEW_COLLECTIONS.items}/rev_tx_q/${REVIEW_COLLECTIONS.auditSubcollection}`
    );
    expect(queryPaths).toContain(
      `${REVIEW_COLLECTIONS.items}/rev_tx_q/${REVIEW_COLLECTIONS.versionsSubcollection}`
    );
    expect(colGetCalls).toHaveLength(0);
  });

  test("falls back safely to subCol.get() only for minimal test doubles that lack query reads", async () => {
    const { db, colGetCalls } = makeTrackingFirestoreDouble({ rejectQueryInTx: true });
    const store = createFirestoreReviewStore(db);
    await store.runTransaction(async (tx) => {
      await tx.saveItem(makeHashedReviewItem({ itemId: "rev_tx_fallback" }));
    });
    const service = createClinicalReviewService(store);
    await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_tx_fallback",
      expectedVersion: 1,
    });

    expect(colGetCalls).toContain(
      `${REVIEW_COLLECTIONS.items}/rev_tx_fallback/${REVIEW_COLLECTIONS.auditSubcollection}`
    );
    expect(colGetCalls).toContain(
      `${REVIEW_COLLECTIONS.items}/rev_tx_fallback/${REVIEW_COLLECTIONS.versionsSubcollection}`
    );
  });

  test("preserves B-005 transactional legacy backfill on first post-migration write", async () => {
    const { db, cols } = makeTrackingFirestoreDouble();
    const store = createFirestoreReviewStore(db);

    const legacyItem = makeHashedReviewItem({ itemId: "rev_b005_bf", version: 1 });
    cols.set(
      REVIEW_COLLECTIONS.items,
      new Map([["rev_b005_bf", legacyItem as unknown as Record<string, unknown>]])
    );
    const legacyEvent = {
      eventId: "evt_legacy_bf_1",
      itemId: "rev_b005_bf",
      action: "CREATED",
      actorUid: "system-legacy",
      actorRoles: [],
      previousStatus: null,
      newStatus: "REVIEW_REQUIRED",
      itemVersion: 1,
      timestamp: legacyItem.createdAt,
      previousEventHash: "GENESIS",
      eventHash: "legacyhash1",
    };
    const legacySnapshot = {
      snapshotId: "ver_rev_b005_bf_v1",
      itemId: "rev_b005_bf",
      version: 1,
      status: "REVIEW_REQUIRED",
      published: false,
      contentHash: legacyItem.contentHash,
      actorUid: "system-legacy",
      action: "CREATED",
      timestamp: legacyItem.createdAt,
    };
    cols.set(
      REVIEW_COLLECTIONS.audit,
      new Map([["rev_b005_bf", { itemId: "rev_b005_bf", events: [legacyEvent] }]])
    );
    cols.set(
      REVIEW_COLLECTIONS.versions,
      new Map([["rev_b005_bf", { itemId: "rev_b005_bf", snapshots: [legacySnapshot] }]])
    );

    const service = createClinicalReviewService(store);
    await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_b005_bf",
      expectedVersion: 1,
    });

    const auditSub = cols.get(
      `${REVIEW_COLLECTIONS.items}/rev_b005_bf/${REVIEW_COLLECTIONS.auditSubcollection}`
    );
    const versionsSub = cols.get(
      `${REVIEW_COLLECTIONS.items}/rev_b005_bf/${REVIEW_COLLECTIONS.versionsSubcollection}`
    );

    expect(auditSub?.has("00000001")).toBe(true);
    expect(auditSub?.get("00000001")?.eventId).toBe("evt_legacy_bf_1");
    expect(auditSub?.has("00000002")).toBe(true);
    expect(versionsSub?.has("00000001")).toBe(true);
    expect(versionsSub?.get("00000001")?.snapshotId).toBe("ver_rev_b005_bf_v1");
    expect(versionsSub?.has("00000002")).toBe(true);
  });
});

describe("Strict SHA-256 contentHash enforcement on newly created/ingested items", () => {
  test("rejects malformed hashes and accepts valid 64-hex SHA-256 digests", () => {
    const validLower = sha256("valid clinical content");
    const validUpper = validLower.toUpperCase();

    expect(isValidSha256Hex(validLower)).toBe(true);
    expect(isValidSha256Hex(validUpper)).toBe(true);
    expect(() => assertValidSha256ContentHash(validLower)).not.toThrow();

    const malformedValues: unknown[] = [
      "sha256:bad",
      "not-a-hash",
      "",
      "a".repeat(63),
      "a".repeat(65),
      "z".repeat(64),
      null,
      undefined,
    ];

    for (const bad of malformedValues) {
      expect(isValidSha256Hex(bad)).toBe(false);
      expect(() => assertValidSha256ContentHash(bad, "test")).toThrow(ReviewWorkflowError);
    }
  });

  test("buildReviewItemFromChunk rejects malformed contentHash values", () => {
    const badChunk = {
      ...makeChunk("c_bad_hash", "doc_bad", "Some text"),
      contentHash: "sha256:bad",
    };
    expect(() => buildReviewItemFromChunk(badChunk)).toThrow(ReviewWorkflowError);
  });

  test("seedItem with strictContentHash rejects malformed hashes on both memory and file stores", async () => {
    const memStore = createInMemoryReviewStore();
    await expect(
      memStore.seedItem(makeHashedReviewItem({ contentHash: "not-a-hash" }), "system", {
        strictContentHash: true,
      })
    ).rejects.toMatchObject({ code: "INVALID_INPUT", statusCode: 400 });

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nurseai-rev-hash-"));
    try {
      const fileStore = createFileReviewStore(path.join(tmpDir, "queue.json"));
      await expect(
        fileStore.seedItem(makeHashedReviewItem({ contentHash: "sha256:bad" }), "system", {
          strictContentHash: true,
        })
      ).rejects.toMatchObject({ code: "INVALID_INPUT", statusCode: 400 });
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
