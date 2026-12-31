import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  ReviewWorkflowError,
  type ClinicalReviewItem,
  type ReviewerIdentity,
} from "../backend/review/contracts";
import {
  createClinicalReviewService,
  verifyAuditChain,
} from "../backend/review/reviewService";
import {
  buildReviewItemFromChunk,
  buildReviewItemFromQuestion,
  createFileReviewStore,
  createFirestoreReviewStore,
  createInMemoryReviewStore,
  type ReviewFirestoreCollectionLike,
  type ReviewFirestoreDocRef,
  type ReviewFirestoreLike,
  type ReviewFirestoreTxLike,
} from "../backend/review/reviewStore";
import {
  createReviewHandlers,
  extractReviewerIdentity,
  type ReviewRequestLike,
  type ReviewResponseLike,
} from "../backend/review/reviewHandler";
import { createFileKnowledgeStore } from "../backend/rag/knowledgeStore";
import { retrieveHybrid } from "../backend/rag/hybridRetriever";

const STUDENT: ReviewerIdentity = { uid: "u-student-1", roles: ["STUDENT"] };
const REVIEWER: ReviewerIdentity = { uid: "u-reviewer-1", roles: ["REVIEWER"] };
const ADMIN: ReviewerIdentity = { uid: "u-admin-1", roles: ["ADMIN"] };
const CLINICAL_REVIEWER: ReviewerIdentity = {
  uid: "u-clin-1",
  roles: ["CLINICAL_REVIEWER"],
  qualificationRef: "TEST-RN-PLACEHOLDER",
};

function makeItem(overrides: Partial<ClinicalReviewItem> = {}): ClinicalReviewItem {
  const now = "2026-12-31T08:00:00.000Z";
  return {
    itemId: "rev_test_1",
    itemType: "KNOWLEDGE_CHUNK",
    refId: "chunk_1",
    title: "Sepsis Initial Resuscitation Evidence",
    status: "REVIEW_REQUIRED",
    published: false,
    version: 1,
    contentHash: "abc123",
    citations: [
      {
        sourceId: "pubmed",
        title: "Sepsis bundle guideline abstract",
        sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/12345678/",
        organization: "NCBI PubMed",
        publicationDate: "2025-01-01",
      },
    ],
    evidence: {
      chunkId: "chunk_1",
      text: "Early antimicrobial therapy is recommended in septic shock.",
      subject: "Medical-Surgical Nursing",
      topic: "Critical Care",
      legalClearance: "CLEARED",
    },
    hasConflict: false,
    notes: [],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeMockRes() {
  let statusCode = 0;
  let payload: unknown;
  const res: ReviewResponseLike = {
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(body: unknown) {
      payload = body;
      return res;
    },
  };
  return {
    res,
    getStatus: () => statusCode,
    getBody: () => payload as Record<string, unknown>,
  };
}

function makeFirestoreDouble(): ReviewFirestoreLike {
  const cols = new Map<string, Map<string, Record<string, unknown>>>();
  const getCol = (name: string) => {
    if (!cols.has(name)) cols.set(name, new Map());
    return cols.get(name)!;
  };
  const makeRef = (colName: string, id: string): ReviewFirestoreDocRef => ({
    async get() {
      const data = getCol(colName).get(id);
      return {
        exists: data !== undefined,
        data: () => (data ? JSON.parse(JSON.stringify(data)) : undefined),
      };
    },
  });
  const colImpl = (name: string): ReviewFirestoreCollectionLike => ({
    doc: (id: string) => {
      const ref = makeRef(name, id);
      return Object.assign(ref, { _col: name, _id: id });
    },
    async get() {
      const docs = [...getCol(name).values()].map((d) => ({
        data: () => JSON.parse(JSON.stringify(d)) as Record<string, unknown>,
      }));
      return { docs };
    },
  });

  let chain = Promise.resolve();
  return {
    collection: colImpl,
    async runTransaction<T>(fn: (tx: ReviewFirestoreTxLike) => Promise<T>): Promise<T> {
      const next = chain.then(async () => {
        const pending: { col: string; id: string; data: Record<string, unknown>; merge?: boolean }[] = [];
        let hasWritten = false;
        const tx: ReviewFirestoreTxLike = {
          async get(ref) {
            if (hasWritten) {
              throw new Error("Firestore transactions require all reads to be executed before all writes.");
            }
            return ref.get();
          },
          set(ref, data, options) {
            hasWritten = true;
            const meta = ref as unknown as { _col: string; _id: string };
            pending.push({ col: meta._col, id: meta._id, data, merge: options?.merge });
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
}

describe("M3 — Human Clinical Review Workflow & Governance", () => {
  test("AC-M3-001: Unauthenticated users cannot access review actions (401)", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const handlers = createReviewHandlers(createClinicalReviewService(store));

    const req: ReviewRequestLike = { params: { itemId: "rev_test_1" }, query: {}, body: { expectedVersion: 1 } };
    const rQueue = makeMockRes();
    await handlers.listQueue(req, rQueue.res);
    expect(rQueue.getStatus()).toBe(401);

    const rApprove = makeMockRes();
    await handlers.approveItem(req, rApprove.res);
    expect(rApprove.getStatus()).toBe(401);
  });

  test("AC-M3-002: Student cannot view queue, approve, reject, or publish (403)", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);

    await expect(service.listQueue(STUDENT)).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
    await expect(service.claimReview(STUDENT, { itemId: "rev_test_1", expectedVersion: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.approveItem(STUDENT, { itemId: "rev_test_1", expectedVersion: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(service.publishItem(STUDENT, { itemId: "rev_test_1", expectedVersion: 1 })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  test("AC-M3-003: Ordinary ADMIN and REVIEWER cannot bypass clinical approval or publish (403)", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);

    // REVIEWER can claim, but cannot approve or publish
    const claimed = await service.claimReview(REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });
    expect(claimed.status).toBe("UNDER_REVIEW");

    await expect(
      service.approveItem(REVIEWER, { itemId: "rev_test_1", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });

    // ADMIN can read queue, but cannot approve or publish
    const queue = await service.listQueue(ADMIN);
    expect(queue.summary.total).toBe(1);

    await expect(
      service.approveItem(ADMIN, { itemId: "rev_test_1", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });

    await expect(
      service.publishItem(ADMIN, { itemId: "rev_test_1", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });

    const detail = await service.getItemDetail(ADMIN, "rev_test_1");
    expect(detail.item.published).toBe(false);
    expect(detail.item.status).toBe("UNDER_REVIEW");
  });

  test("AC-M3-004: Spoofed role in request body is ignored; only verified token claims count", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const handlers = createReviewHandlers(createClinicalReviewService(store));

    const identity = extractReviewerIdentity({ uid: "u-spoof" });
    expect(identity?.roles).toEqual(["STUDENT"]);

    const req: ReviewRequestLike = {
      user: { uid: "u-spoof", roles: ["STUDENT"] },
      params: { itemId: "rev_test_1" },
      query: {},
      body: { expectedVersion: 1, role: "CLINICAL_REVIEWER", roles: ["CLINICAL_REVIEWER"] },
    };
    const r = makeMockRes();
    await handlers.approveItem(req, r.res);
    expect(r.getStatus()).toBe(403);
  });

  test("AC-M3-005: Qualified CLINICAL_REVIEWER can claim, approve, and publish eligible item", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);

    const claimed = await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });
    expect(claimed.status).toBe("UNDER_REVIEW");
    expect(claimed.published).toBe(false);

    const approved = await service.approveItem(CLINICAL_REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: claimed.version,
      reason: "Evidence matches standard nursing bundle.",
    });
    expect(approved.status).toBe("HUMAN_VERIFIED");
    expect(approved.published).toBe(false); // Separate explicit publish step
    expect(approved.approvedByUid).toBe(CLINICAL_REVIEWER.uid);

    const published = await service.publishItem(CLINICAL_REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: approved.version,
    });
    expect(published.status).toBe("PUBLISHED");
    expect(published.published).toBe(true);
    expect(published.publishedByUid).toBe(CLINICAL_REVIEWER.uid);

    const detail = await service.getItemDetail(ADMIN, "rev_test_1");
    expect(detail.auditIntegrityValid).toBe(true);
    expect(detail.auditHistory).toHaveLength(4);
    expect(detail.versionHistory).toHaveLength(4);
  });

  test("AC-M3-006: Rejected material remains unpublished and cannot be published", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);

    const claimed = await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });
    const rejected = await service.rejectItem(CLINICAL_REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: claimed.version,
      reason: "Outdated guideline recommendation.",
    });
    expect(rejected.status).toBe("REJECTED");
    expect(rejected.published).toBe(false);

    await expect(
      service.publishItem(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: rejected.version })
    ).rejects.toMatchObject({ code: "INVALID_TRANSITION", statusCode: 409 });
  });

  test("AC-M3-007: Revision request and resubmit workflow preserves audit trail", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);

    const v2 = await service.claimReview(REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });
    const v3 = await service.requestRevision(REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: v2.version,
      reason: "Add exact dosing safety warning.",
    });
    expect(v3.status).toBe("REVISION_REQUESTED");
    expect(v3.published).toBe(false);

    const v4 = await service.resubmitForReview(ADMIN, {
      itemId: "rev_test_1",
      expectedVersion: v3.version,
      reason: "Warning added with citation.",
    });
    expect(v4.status).toBe("REVIEW_REQUIRED");

    const v5 = await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: v4.version });
    const v6 = await service.approveItem(CLINICAL_REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: v5.version,
    });
    expect(v6.status).toBe("HUMAN_VERIFIED");
    const detail = await service.getItemDetail(ADMIN, "rev_test_1");
    expect(detail.auditIntegrityValid).toBe(true);
    expect(detail.auditHistory.map((e) => e.action)).toEqual([
      "CREATED",
      "CLAIMED",
      "REVISION_REQUESTED",
      "RESUBMITTED",
      "CLAIMED",
      "APPROVED",
    ]);
  });

  test("AC-M3-008: Missing citations block approval and publication", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem({ citations: [] }));
    const service = createClinicalReviewService(store);

    const claimed = await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });
    await expect(
      service.approveItem(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "MISSING_CITATIONS", statusCode: 400 });
  });

  test("AC-M3-009: Conflicting evidence blocks approval until explicitly acknowledged", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(
      makeItem({
        hasConflict: true,
        conflictNote: "Two sources disagree on first-line fluid choice.",
      })
    );
    const service = createClinicalReviewService(store);

    const claimed = await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });
    await expect(
      service.approveItem(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: claimed.version })
    ).rejects.toMatchObject({ code: "CONFLICT_NOT_ACKNOWLEDGED", statusCode: 400 });

    const approved = await service.approveItem(CLINICAL_REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: claimed.version,
      conflictAcknowledged: true,
    });
    expect(approved.status).toBe("HUMAN_VERIFIED");
  });

  test("AC-M3-010: Audit history tampering is detected by SHA-256 hash chain", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);
    await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });

    const detail = await service.getItemDetail(ADMIN, "rev_test_1");
    expect(verifyAuditChain(detail.auditHistory)).toBe(true);

    const tampered = detail.auditHistory.map((e, i) =>
      i === 1 ? { ...e, actorUid: "u-attacker" } : { ...e }
    );
    expect(verifyAuditChain(tampered)).toBe(false);
  });

  test("AC-M3-011: Concurrent review decisions cannot corrupt records (optimistic concurrency)", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);

    const claimed = await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_test_1", expectedVersion: 1 });
    const [resA, resB] = await Promise.allSettled([
      service.approveItem(CLINICAL_REVIEWER, {
        itemId: "rev_test_1",
        expectedVersion: claimed.version,
      }),
      service.rejectItem(REVIEWER, {
        itemId: "rev_test_1",
        expectedVersion: claimed.version,
        reason: "Concurrent rejection attempt.",
      }),
    ]);

    const fulfilled = [resA, resB].filter((r) => r.status === "fulfilled");
    const rejected = [resA, resB].filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const err = (rejected[0] as PromiseRejectedResult).reason as ReviewWorkflowError;
    expect(err.code).toBe("CONCURRENCY_CONFLICT");
    expect(err.statusCode).toBe(409);
  });

  test("AC-M3-012: Idempotency key prevents duplicate audit events on retried requests", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem());
    const service = createClinicalReviewService(store);

    const first = await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: 1,
      idempotencyKey: "claim-idem-1",
    });
    const retry = await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_test_1",
      expectedVersion: 1,
      idempotencyKey: "claim-idem-1",
    });
    expect(retry.version).toBe(first.version);
    const detail = await service.getItemDetail(ADMIN, "rev_test_1");
    expect(detail.auditHistory).toHaveLength(2); // CREATED + single CLAIMED
  });

  test("AC-M3-013: Generated NORCET questions remain unpublished until approval & publication", async () => {
    const store = createInMemoryReviewStore();
    const item = buildReviewItemFromQuestion(
      {
        candidate: {
          id: "q_gen_1",
          questionText: "A patient with septic shock requires priority nursing intervention.",
          options: ["Administer prescribed antibiotics", "Delay fluids", "Discharge", "Ignore lactate"],
          correctOptionIndex: 0,
          explanation: "Early antibiotic administration reduces mortality.",
          incorrectOptionExplanations: [
            { optionIndex: 1, explanation: "Delaying fluids worsens hypoperfusion." },
            { optionIndex: 2, explanation: "Septic shock is life-threatening." },
            { optionIndex: 3, explanation: "Lactate guides resuscitation." },
          ],
          subjectId: "subj_med_surg",
          topicId: "topic_critical",
          conceptId: "concept_sepsis",
          difficulty: "MODERATE",
          cognitiveLevel: "APPLICATION",
          questionFormat: "CLINICAL_SCENARIO",
          origin: "AI_GENERATED",
          sourceReferences: [{ sourceId: "pubmed", chunkId: "chunk_1", title: "Sepsis nursing guideline" }],
          modelVersion: "test-model",
          promptVersion: "v1",
          meta: {
            verificationStatus: "REVIEW_REQUIRED",
            published: false,
          },
        },
        validation: { valid: true, errors: [], maxDuplicateSimilarity: 0 },
      },
      [
        {
          sourceId: "pubmed",
          title: "Sepsis nursing guideline",
          sourceUrl: "https://pubmed.ncbi.nlm.nih.gov/99999999/",
        },
      ]
    );
    expect(item.status).toBe("REVIEW_REQUIRED");
    expect(item.published).toBe(false);

    await store.seedItem(item);
    const service = createClinicalReviewService(store);
    const detail = await service.getItemDetail(ADMIN, item.itemId);
    expect(detail.item.published).toBe(false);
    expect(detail.item.status).toBe("REVIEW_REQUIRED");
  });

  test("AC-M3-014: Existing 6 PubMed abstracts and 26 REVIEW_REQUIRED chunks remain preserved and excluded from prod retrieval", async () => {
    const ks = createFileKnowledgeStore(path.resolve("data/rag/knowledge-store.json"));
    const stats = ks.getStats();
    const chunks = ks.getAllChunks();
    expect(stats.documents).toBe(6);
    expect(stats.chunks).toBe(26);
    expect(chunks.every((c) => c.verificationStatus === "REVIEW_REQUIRED")).toBe(true);

    // Production retrieval must return 0 unreviewed chunks
    const prodRetrieval = retrieveHybrid("sepsis nursing care", chunks, {
      includeReviewRequired: false,
    });
    expect(prodRetrieval.results).toHaveLength(0);
    expect(prodRetrieval.excludedCount).toBe(26);

    // Seeding into review store preserves REVIEW_REQUIRED
    const reviewStore = createInMemoryReviewStore();
    for (const c of chunks) {
      await reviewStore.seedItem(buildReviewItemFromChunk(c));
    }
    const q = await createClinicalReviewService(reviewStore).listQueue(ADMIN);
    expect(q.summary.total).toBe(26);
    expect(q.summary.byStatus.REVIEW_REQUIRED).toBe(26);
    expect(q.summary.publishedCount).toBe(0);
  });

  test("AC-M3-015: Firestore transactional adapter executes lifecycle & audit cleanly", async () => {
    const db = makeFirestoreDouble();
    const fsStore = createFirestoreReviewStore(db);
    // Seed directly via transaction
    await fsStore.runTransaction(async (tx) => {
      await tx.saveItem(makeItem({ itemId: "rev_fs_1" }));
    });
    const service = createClinicalReviewService(fsStore);
    const v2 = await service.claimReview(CLINICAL_REVIEWER, { itemId: "rev_fs_1", expectedVersion: 1 });
    const v3 = await service.approveItem(CLINICAL_REVIEWER, { itemId: "rev_fs_1", expectedVersion: v2.version });
    const v4 = await service.publishItem(CLINICAL_REVIEWER, { itemId: "rev_fs_1", expectedVersion: v3.version });
    expect(v4.status).toBe("PUBLISHED");
    expect(v4.published).toBe(true);
    const detail = await service.getItemDetail(ADMIN, "rev_fs_1");
    expect(detail.auditIntegrityValid).toBe(true);
    expect(detail.versionHistory).toHaveLength(3);
  });

  test("AC-M3-016: File-backed review store persists decisions atomically across reloads", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nurseai-review-"));
    const storeFile = path.join(tmpDir, "queue.json");
    try {
      const store1 = createFileReviewStore(storeFile);
      await store1.seedItem(makeItem({ itemId: "rev_file_1" }));
      const s1 = createClinicalReviewService(store1);
      await s1.claimReview(CLINICAL_REVIEWER, { itemId: "rev_file_1", expectedVersion: 1 });

      // Reload from disk with a fresh instance
      const store2 = createFileReviewStore(storeFile);
      const s2 = createClinicalReviewService(store2);
      const detail = await s2.getItemDetail(ADMIN, "rev_file_1");
      expect(detail.item.status).toBe("UNDER_REVIEW");
      expect(detail.item.version).toBe(2);
      expect(detail.auditIntegrityValid).toBe(true);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  test("AC-M3-017: Non-CLEARED legalClearance blocks clinical approval", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(
      makeItem({
        itemId: "rev_pending_legal",
        evidence: {
          chunkId: "chunk_pending",
          text: "Evidence pending legal clearance.",
          legalClearance: "PENDING",
        },
      })
    );
    const service = createClinicalReviewService(store);
    const claimed = await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_pending_legal",
      expectedVersion: 1,
    });
    await expect(
      service.approveItem(CLINICAL_REVIEWER, {
        itemId: "rev_pending_legal",
        expectedVersion: claimed.version,
      })
    ).rejects.toMatchObject({ code: "LEGAL_CLEARANCE_REQUIRED", statusCode: 400 });
  });

  test("AC-M3-018: Idempotency key is scoped by actor, permission, and itemId", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem({ itemId: "rev_scope_a" }));
    await store.seedItem(makeItem({ itemId: "rev_scope_b" }));
    const service = createClinicalReviewService(store);

    const a = await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_scope_a",
      expectedVersion: 1,
      idempotencyKey: "shared-key",
    });
    const b = await service.claimReview(CLINICAL_REVIEWER, {
      itemId: "rev_scope_b",
      expectedVersion: 1,
      idempotencyKey: "shared-key",
    });
    expect(a.itemId).toBe("rev_scope_a");
    expect(b.itemId).toBe("rev_scope_b");
    expect(b.status).toBe("UNDER_REVIEW");
  });

  test("AC-M3-019: Multi-role authorRole picks authorizing clinical role over STUDENT", async () => {
    const store = createInMemoryReviewStore();
    await store.seedItem(makeItem({ itemId: "rev_multirole" }));
    const service = createClinicalReviewService(store);
    const dualRole: ReviewerIdentity = {
      uid: "u-dual",
      roles: ["STUDENT", "CLINICAL_REVIEWER"],
    };
    const updated = await service.addNote(dualRole, {
      itemId: "rev_multirole",
      expectedVersion: 1,
      note: "Checked against INC syllabus.",
    });
    expect(updated.notes[0].authorRole).toBe("CLINICAL_REVIEWER");
  });
});
