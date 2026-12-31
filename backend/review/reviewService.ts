import * as crypto from "crypto";
import {
  ALLOWED_REVIEW_TRANSITIONS,
  hasReviewPermission,
  isCitationValid,
  isValidSha256Hex,
  ReviewWorkflowError,
  type ClinicalReviewItem,
  type ClinicalRole,
  type ReviewActionType,
  type ReviewAuditEvent,
  type ReviewerIdentity,
  type ReviewItemType,
  type ReviewPermission,
  type ReviewStatus,
  type ReviewVersionSnapshot,
} from "./contracts.ts";

export interface ReviewQueueFilter {
  status?: ReviewStatus;
  itemType?: ReviewItemType;
  hasConflict?: boolean;
}

export interface ReviewQueueSummary {
  total: number;
  byStatus: Record<ReviewStatus, number>;
  withConflicts: number;
  publishedCount: number;
}

export interface ReviewDecisionInput {
  itemId: string;
  expectedVersion: number;
  reason?: string;
  note?: string;
  conflictAcknowledged?: boolean;
  idempotencyKey?: string;
  now?: Date;
}

export interface ReviewItemDetail {
  item: ClinicalReviewItem;
  auditHistory: ReviewAuditEvent[];
  versionHistory: ReviewVersionSnapshot[];
  auditIntegrityValid: boolean;
}

export interface ClinicalReviewTx {
  getItem(itemId: string): Promise<ClinicalReviewItem | undefined>;
  saveItem(item: ClinicalReviewItem): Promise<void>;
  getAuditHistory(itemId: string): Promise<ReviewAuditEvent[]>;
  appendAuditEvent(event: ReviewAuditEvent): Promise<void>;
  saveVersionSnapshot(snapshot: ReviewVersionSnapshot): Promise<void>;
  getVersionHistory(itemId: string): Promise<ReviewVersionSnapshot[]>;
  getIdempotencyResult(key: string): Promise<ClinicalReviewItem | undefined>;
  saveIdempotencyResult(key: string, item: ClinicalReviewItem): Promise<void>;
}

export interface ClinicalReviewStore {
  runTransaction<T>(fn: (tx: ClinicalReviewTx) => Promise<T>): Promise<T>;
  listItems(filter?: ReviewQueueFilter): Promise<ClinicalReviewItem[]>;
}

function cloneItem(item: ClinicalReviewItem): ClinicalReviewItem {
  return {
    ...item,
    citations: item.citations.map((c) => ({ ...c })),
    notes: item.notes.map((n) => ({ ...n })),
    evidence: item.evidence ? { ...item.evidence } : undefined,
    question: item.question
      ? { ...item.question, options: [...item.question.options] }
      : undefined,
    conflictingItemIds: item.conflictingItemIds
      ? [...item.conflictingItemIds]
      : undefined,
  };
}

export function computeAuditEventHash(
  payload: Omit<ReviewAuditEvent, "eventHash">
): string {
  const canonical = JSON.stringify({
    eventId: payload.eventId,
    itemId: payload.itemId,
    action: payload.action,
    actorUid: payload.actorUid,
    actorRoles: [...payload.actorRoles].sort(),
    previousStatus: payload.previousStatus,
    newStatus: payload.newStatus,
    itemVersion: payload.itemVersion,
    reason: payload.reason ?? null,
    conflictAcknowledged: payload.conflictAcknowledged ?? false,
    timestamp: payload.timestamp,
    previousEventHash: payload.previousEventHash,
  });
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

/**
 * Verifies the append-only SHA-256 hash chain for an item's audit history.
 * Detects silent modification, deletion, or reordering of audit events.
 */
export function verifyAuditChain(events: ReviewAuditEvent[]): boolean {
  if (events.length === 0) return true;
  let expectedPrev = "GENESIS";
  for (const event of events) {
    if (event.previousEventHash !== expectedPrev) return false;
    const { eventHash, ...rest } = event;
    const recomputed = computeAuditEventHash(rest);
    if (eventHash !== recomputed) return false;
    expectedPrev = eventHash;
  }
  return true;
}

function assertAuthorized(
  actor: ReviewerIdentity | null | undefined,
  permission: ReviewPermission
): asserts actor is ReviewerIdentity {
  if (!actor || !actor.uid) {
    throw new ReviewWorkflowError(
      "UNAUTHENTICATED",
      "Authentication is required to access clinical review actions."
    );
  }
  if (!hasReviewPermission(actor, permission)) {
    throw new ReviewWorkflowError(
      "FORBIDDEN",
      `Role(s) [${actor.roles.join(", ")}] are not authorized for ${permission}.`
    );
  }
}

function assertValidTransition(from: ReviewStatus, to: ReviewStatus): void {
  const allowed = ALLOWED_REVIEW_TRANSITIONS[from] ?? [];
  if (!allowed.includes(to)) {
    throw new ReviewWorkflowError(
      "INVALID_TRANSITION",
      `Cannot transition review item from ${from} to ${to}.`
    );
  }
}

function pickAuthorRole(
  actor: ReviewerIdentity,
  permission: ReviewPermission
): ClinicalRole {
  const priority: ClinicalRole[] = [
    "CLINICAL_REVIEWER",
    "REVIEWER",
    "ADMIN",
    "STUDENT",
  ];
  for (const role of priority) {
    if (actor.roles.includes(role) && hasReviewPermission({ ...actor, roles: [role] }, permission)) {
      return role;
    }
  }
  return actor.roles[0];
}

function assertLegalClearance(item: ClinicalReviewItem): void {
  if (!item.evidence && !item.question) {
    throw new ReviewWorkflowError(
      "LEGAL_CLEARANCE_REQUIRED",
      "Item must carry evidence or question payload with CLEARED legalClearance before approval or publication."
    );
  }
  if (item.evidence && item.evidence.legalClearance !== "CLEARED") {
    throw new ReviewWorkflowError(
      "LEGAL_CLEARANCE_REQUIRED",
      `Evidence legal clearance must be CLEARED before clinical approval or publication (current: ${String(item.evidence.legalClearance)}).`
    );
  }
  if (item.question && item.question.legalClearance !== "CLEARED") {
    throw new ReviewWorkflowError(
      "LEGAL_CLEARANCE_REQUIRED",
      `Question legal clearance must be CLEARED before clinical approval or publication (current: ${String(item.question.legalClearance)}).`
    );
  }
}

function buildScopedIdempotencyKey(
  actor: ReviewerIdentity,
  permission: ReviewPermission,
  itemId: string,
  rawKey: string
): string {
  return crypto
    .createHash("sha256")
    .update(`${actor.uid}:${permission}:${itemId}:${rawKey}`, "utf8")
    .digest("hex");
}

function assertCitationsPresent(item: ClinicalReviewItem): void {
  if (
    !Array.isArray(item.citations) ||
    item.citations.length === 0 ||
    !item.citations.every(isCitationValid)
  ) {
    throw new ReviewWorkflowError(
      "MISSING_CITATIONS",
      "Clinical approval and publication require at least one valid citation with sourceId, title, and http(s) sourceUrl."
    );
  }
}

function buildAuditAndSnapshot(
  item: ClinicalReviewItem,
  action: ReviewActionType,
  actor: ReviewerIdentity,
  previousStatus: ReviewStatus | null,
  timestamp: string,
  prevEvents: ReviewAuditEvent[],
  reason?: string,
  conflictAcknowledged?: boolean
): { event: ReviewAuditEvent; snapshot: ReviewVersionSnapshot } {
  const previousEventHash =
    prevEvents.length > 0
      ? prevEvents[prevEvents.length - 1].eventHash
      : "GENESIS";

  const eventBase: Omit<ReviewAuditEvent, "eventHash"> = {
    eventId: `evt_${crypto.randomUUID()}`,
    itemId: item.itemId,
    action,
    actorUid: actor.uid,
    actorRoles: [...actor.roles],
    previousStatus,
    newStatus: item.status,
    itemVersion: item.version,
    reason,
    conflictAcknowledged,
    timestamp,
    previousEventHash,
  };

  const event: ReviewAuditEvent = {
    ...eventBase,
    eventHash: computeAuditEventHash(eventBase),
  };

  const snapshot: ReviewVersionSnapshot = {
    snapshotId: `ver_${item.itemId}_v${item.version}`,
    itemId: item.itemId,
    version: item.version,
    status: item.status,
    published: item.published,
    contentHash: item.contentHash,
    actorUid: actor.uid,
    action,
    timestamp,
  };

  return { event, snapshot };
}

function recomputeItemContentHash(item: ClinicalReviewItem): string | null {
  if (item.itemType === "KNOWLEDGE_CHUNK" && item.evidence && typeof item.evidence.text === "string") {
    return crypto.createHash("sha256").update(item.evidence.text, "utf8").digest("hex");
  }
  if (item.itemType === "NORCET_QUESTION" && item.question) {
    return crypto
      .createHash("sha256")
      .update(
        JSON.stringify({
          questionText: item.question.stem,
          options: item.question.options,
          answer: item.question.correctOptionIndex,
        }),
        "utf8"
      )
      .digest("hex");
  }
  return null;
}

function assertContentHashIntegrity(
  item: ClinicalReviewItem,
  versionHistory: ReviewVersionSnapshot[]
): void {
  if (!item.contentHash || typeof item.contentHash !== "string") {
    throw new ReviewWorkflowError(
      "CONTENT_HASH_MISMATCH",
      "Item is missing contentHash and cannot be approved or published."
    );
  }

  // Verify against initial version snapshot if available (detects hash tampering even for legacy synthetic hashes)
  if (versionHistory.length > 0 && versionHistory[0].contentHash !== item.contentHash) {
    throw new ReviewWorkflowError(
      "CONTENT_HASH_MISMATCH",
      `Content hash mismatch for ${item.itemId}: current hash does not match initial version snapshot.`
    );
  }

  // For SHA-256 content hashes, fail closed if recomputed hash does not match stored hash
  if (isValidSha256Hex(item.contentHash)) {
    const recomputed = recomputeItemContentHash(item);
    if (!recomputed || recomputed.toLowerCase() !== item.contentHash.toLowerCase()) {
      throw new ReviewWorkflowError(
        "CONTENT_HASH_MISMATCH",
        `Content hash integrity check failed for ${item.itemId}: payload appears modified since ingestion.`
      );
    }
  }
}

export interface ClinicalReviewServiceOptions {
  /**
   * Optional hook called after a review item is committed to PUBLISHED status
   * (e.g. to propagate verificationStatus: "PUBLISHED" into the RAG knowledge store).
   */
  onPublished?: (item: ClinicalReviewItem) => Promise<void> | void;
}

export function createClinicalReviewService(
  store: ClinicalReviewStore,
  options: ClinicalReviewServiceOptions = {}
) {
  async function mutateWithGovernance(
    actor: ReviewerIdentity | null | undefined,
    permission: ReviewPermission,
    input: ReviewDecisionInput,
    handler: (
      item: ClinicalReviewItem,
      nowIso: string,
      versionHistory: ReviewVersionSnapshot[]
    ) => {
      updated: ClinicalReviewItem;
      action: ReviewActionType;
      previousStatus: ReviewStatus;
      reason?: string;
      conflictAcknowledged?: boolean;
    }
  ): Promise<ClinicalReviewItem> {
    assertAuthorized(actor, permission);

    if (!input.itemId || typeof input.itemId !== "string") {
      throw new ReviewWorkflowError("INVALID_INPUT", "itemId is required.");
    }
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 1) {
      throw new ReviewWorkflowError(
        "INVALID_INPUT",
        "expectedVersion must be a positive integer."
      );
    }

    const nowIso = (input.now ?? new Date()).toISOString();
    const scopedIdemKey = input.idempotencyKey
      ? buildScopedIdempotencyKey(actor, permission, input.itemId, input.idempotencyKey)
      : undefined;

    return store.runTransaction(async (tx) => {
      // ALL reads MUST execute before any writes (required by real Firestore transactions)
      if (scopedIdemKey) {
        const cached = await tx.getIdempotencyResult(scopedIdemKey);
        if (cached) return cloneItem(cached);
      }

      const current = await tx.getItem(input.itemId);
      if (!current) {
        throw new ReviewWorkflowError(
          "NOT_FOUND",
          `Review item not found: ${input.itemId}`
        );
      }

      if (current.version !== input.expectedVersion) {
        throw new ReviewWorkflowError(
          "CONCURRENCY_CONFLICT",
          `Version mismatch for ${input.itemId}: expected v${input.expectedVersion}, actual v${current.version}. Reload before submitting your decision.`
        );
      }

      const prevEvents = await tx.getAuditHistory(input.itemId);
      // Pre-read version history before writes so Firestore adapter never does read-after-write
      const versionHistory = await tx.getVersionHistory(input.itemId);

      const { updated, action, previousStatus, reason, conflictAcknowledged } =
        handler(cloneItem(current), nowIso, versionHistory);

      // Final hard invariant: published is strictly true only when status === PUBLISHED
      if (updated.status !== "PUBLISHED") {
        updated.published = false;
      }

      updated.version = current.version + 1;
      updated.updatedAt = nowIso;

      const { event, snapshot } = buildAuditAndSnapshot(
        updated,
        action,
        actor,
        previousStatus,
        nowIso,
        prevEvents,
        reason,
        conflictAcknowledged
      );

      // Writes only after all reads are complete
      await tx.saveItem(updated);
      await tx.appendAuditEvent(event);
      await tx.saveVersionSnapshot(snapshot);
      if (scopedIdemKey) {
        await tx.saveIdempotencyResult(scopedIdemKey, updated);
      }

      return cloneItem(updated);
    });
  }

  return {
    async listQueue(
      actor: ReviewerIdentity | null | undefined,
      filter?: ReviewQueueFilter
    ): Promise<{ items: ClinicalReviewItem[]; summary: ReviewQueueSummary }> {
      assertAuthorized(actor, "VIEW_QUEUE");
      const allItems = await store.listItems();
      const byStatus: Record<ReviewStatus, number> = {
        REVIEW_REQUIRED: 0,
        UNDER_REVIEW: 0,
        REVISION_REQUESTED: 0,
        HUMAN_VERIFIED: 0,
        REJECTED: 0,
        PUBLISHED: 0,
      };
      let withConflicts = 0;
      let publishedCount = 0;

      for (const item of allItems) {
        byStatus[item.status]++;
        if (item.hasConflict) withConflicts++;
        if (item.published) publishedCount++;
      }

      const filtered = filter
        ? allItems.filter((item) => {
            if (filter.status && item.status !== filter.status) return false;
            if (filter.itemType && item.itemType !== filter.itemType) return false;
            if (
              typeof filter.hasConflict === "boolean" &&
              item.hasConflict !== filter.hasConflict
            ) {
              return false;
            }
            return true;
          })
        : allItems;

      return {
        items: filtered.map(cloneItem),
        summary: {
          total: allItems.length,
          byStatus,
          withConflicts,
          publishedCount,
        },
      };
    },

    async getItemDetail(
      actor: ReviewerIdentity | null | undefined,
      itemId: string
    ): Promise<ReviewItemDetail> {
      assertAuthorized(actor, "VIEW_QUEUE");
      return store.runTransaction(async (tx) => {
        const item = await tx.getItem(itemId);
        if (!item) {
          throw new ReviewWorkflowError(
            "NOT_FOUND",
            `Review item not found: ${itemId}`
          );
        }
        const auditHistory = await tx.getAuditHistory(itemId);
        const versionHistory = await tx.getVersionHistory(itemId);
        return {
          item: cloneItem(item),
          auditHistory: auditHistory.map((e) => ({ ...e, actorRoles: [...e.actorRoles] })),
          versionHistory: versionHistory.map((v) => ({ ...v })),
          auditIntegrityValid: verifyAuditChain(auditHistory),
        };
      });
    },

    async claimReview(
      actor: ReviewerIdentity | null | undefined,
      input: ReviewDecisionInput
    ): Promise<ClinicalReviewItem> {
      return mutateWithGovernance(actor, "CLAIM_REVIEW", input, (item) => {
        assertValidTransition(item.status, "UNDER_REVIEW");
        const previousStatus = item.status;
        item.status = "UNDER_REVIEW";
        item.assignedReviewerUid = actor!.uid;
        return { updated: item, action: "CLAIMED", previousStatus };
      });
    },

    async addNote(
      actor: ReviewerIdentity | null | undefined,
      input: ReviewDecisionInput
    ): Promise<ClinicalReviewItem> {
      return mutateWithGovernance(actor, "ADD_NOTE", input, (item, nowIso) => {
        const text = (input.note ?? input.reason ?? "").trim();
        if (!text) {
          throw new ReviewWorkflowError(
            "MISSING_REASON",
            "Reviewer note text cannot be empty."
          );
        }
        const primaryRole = pickAuthorRole(actor!, "ADD_NOTE");
        item.notes.push({
          noteId: `note_${crypto.randomUUID()}`,
          authorUid: actor!.uid,
          authorRole: primaryRole,
          text,
          createdAt: nowIso,
        });
        return {
          updated: item,
          action: "NOTE_ADDED",
          previousStatus: item.status,
          reason: text,
        };
      });
    },

    async requestRevision(
      actor: ReviewerIdentity | null | undefined,
      input: ReviewDecisionInput
    ): Promise<ClinicalReviewItem> {
      return mutateWithGovernance(actor, "REQUEST_REVISION", input, (item, nowIso) => {
        assertValidTransition(item.status, "REVISION_REQUESTED");
        const reason = (input.reason ?? input.note ?? "").trim();
        if (!reason) {
          throw new ReviewWorkflowError(
            "MISSING_REASON",
            "A reason is required when requesting revisions."
          );
        }
        const previousStatus = item.status;
        item.status = "REVISION_REQUESTED";
        item.revisionReason = reason;
        item.published = false;
        item.notes.push({
          noteId: `note_${crypto.randomUUID()}`,
          authorUid: actor!.uid,
          authorRole: pickAuthorRole(actor!, "REQUEST_REVISION"),
          text: `Revision requested: ${reason}`,
          createdAt: nowIso,
        });
        return { updated: item, action: "REVISION_REQUESTED", previousStatus, reason };
      });
    },

    async resubmitForReview(
      actor: ReviewerIdentity | null | undefined,
      input: ReviewDecisionInput
    ): Promise<ClinicalReviewItem> {
      return mutateWithGovernance(actor, "RESUBMIT", input, (item) => {
        assertValidTransition(item.status, "REVIEW_REQUIRED");
        const previousStatus = item.status;
        item.status = "REVIEW_REQUIRED";
        item.assignedReviewerUid = undefined;
        item.published = false;
        return {
          updated: item,
          action: "RESUBMITTED",
          previousStatus,
          reason: input.reason?.trim() || "Resubmitted for clinical review",
        };
      });
    },

    async rejectItem(
      actor: ReviewerIdentity | null | undefined,
      input: ReviewDecisionInput
    ): Promise<ClinicalReviewItem> {
      return mutateWithGovernance(actor, "REJECT", input, (item, nowIso) => {
        assertValidTransition(item.status, "REJECTED");
        const reason = (input.reason ?? input.note ?? "").trim();
        if (!reason) {
          throw new ReviewWorkflowError(
            "MISSING_REASON",
            "A clinical/quality reason is required when rejecting an item."
          );
        }
        const previousStatus = item.status;
        item.status = "REJECTED";
        item.rejectionReason = reason;
        item.published = false;
        item.notes.push({
          noteId: `note_${crypto.randomUUID()}`,
          authorUid: actor!.uid,
          authorRole: pickAuthorRole(actor!, "REJECT"),
          text: `Rejected: ${reason}`,
          createdAt: nowIso,
        });
        return { updated: item, action: "REJECTED", previousStatus, reason };
      });
    },

    async approveItem(
      actor: ReviewerIdentity | null | undefined,
      input: ReviewDecisionInput
    ): Promise<ClinicalReviewItem> {
      return mutateWithGovernance(actor, "APPROVE_CLINICAL", input, (item, nowIso, versionHistory) => {
        assertValidTransition(item.status, "HUMAN_VERIFIED");
        assertCitationsPresent(item);
        assertLegalClearance(item);
        assertContentHashIntegrity(item, versionHistory);
        if (item.hasConflict && input.conflictAcknowledged !== true) {
          throw new ReviewWorkflowError(
            "CONFLICT_NOT_ACKNOWLEDGED",
            "This item has conflicting evidence flagged. Qualified reviewer must explicitly acknowledge the conflict before approval."
          );
        }
        const previousStatus = item.status;
        item.status = "HUMAN_VERIFIED";
        item.approvedByUid = actor!.uid;
        item.approvedAt = nowIso;
        item.published = false; // Publication is a separate explicit action
        return {
          updated: item,
          action: "APPROVED",
          previousStatus,
          reason: input.reason?.trim() || input.note?.trim(),
          conflictAcknowledged: item.hasConflict ? true : false,
        };
      });
    },

    async publishItem(
      actor: ReviewerIdentity | null | undefined,
      input: ReviewDecisionInput
    ): Promise<ClinicalReviewItem> {
      const published = await mutateWithGovernance(
        actor,
        "PUBLISH_CLINICAL",
        input,
        (item, nowIso, versionHistory) => {
          assertValidTransition(item.status, "PUBLISHED");
          assertCitationsPresent(item);
          assertLegalClearance(item);
          assertContentHashIntegrity(item, versionHistory);
          const previousStatus = item.status;
          item.status = "PUBLISHED";
          item.published = true;
          item.publishedByUid = actor!.uid;
          item.publishedAt = nowIso;
          return {
            updated: item,
            action: "PUBLISHED",
            previousStatus,
            reason: input.reason?.trim(),
          };
        }
      );
      if (options.onPublished) {
        await options.onPublished(cloneItem(published));
      }
      return published;
    },
  };
}
