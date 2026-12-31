import {
  ALL_CLINICAL_ROLES,
  ReviewWorkflowError,
  type ClinicalRole,
  type ReviewerIdentity,
  type ReviewItemType,
  type ReviewStatus,
} from "./contracts.ts";
import { createClinicalReviewService } from "./reviewService.ts";

export interface ReviewRequestLike {
  user?: {
    uid?: string;
    name?: string;
    role?: string;
    roles?: unknown;
    qualificationRef?: string;
  };
  params: Record<string, string | undefined>;
  query: Record<string, unknown>;
  body?: Record<string, unknown>;
  headers?: Record<string, string | string[] | undefined>;
}

export interface ReviewResponseLike {
  status(code: number): ReviewResponseLike;
  json(body: unknown): ReviewResponseLike;
}

/**
 * Extracts reviewer identity strictly from verified Firebase Auth token claims
 * (`req.user`). NEVER trusts role claims from request body or query params.
 */
export function extractReviewerIdentity(
  user: ReviewRequestLike["user"]
): ReviewerIdentity | null {
  if (!user || typeof user.uid !== "string" || !user.uid.trim()) {
    return null;
  }

  const rawRoles: string[] = [];
  if (Array.isArray(user.roles)) {
    for (const r of user.roles) {
      if (typeof r === "string") rawRoles.push(r.toUpperCase());
    }
  }
  if (typeof user.role === "string") {
    rawRoles.push(user.role.toUpperCase());
  }

  const validRoles = Array.from(
    new Set(
      rawRoles.filter((r): r is ClinicalRole =>
        (ALL_CLINICAL_ROLES as readonly string[]).includes(r)
      )
    )
  );

  // Default any authenticated user without explicit custom claims to STUDENT
  if (validRoles.length === 0) {
    validRoles.push("STUDENT");
  }

  return {
    uid: user.uid,
    displayName: user.name,
    roles: validRoles,
    qualificationRef: user.qualificationRef,
  };
}

const VALID_REVIEW_STATUSES = new Set<ReviewStatus>([
  "REVIEW_REQUIRED",
  "UNDER_REVIEW",
  "REVISION_REQUESTED",
  "HUMAN_VERIFIED",
  "REJECTED",
  "PUBLISHED",
]);

const VALID_REVIEW_ITEM_TYPES = new Set<ReviewItemType>([
  "KNOWLEDGE_CHUNK",
  "NORCET_QUESTION",
]);

function sendError(res: ReviewResponseLike, err: unknown): void {
  if (err instanceof ReviewWorkflowError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  res.status(500).json({ error: "Internal clinical review error", code: "INTERNAL_ERROR" });
}

function headerValue(
  headers: ReviewRequestLike["headers"],
  key: string
): string | undefined {
  const val = headers?.[key] ?? headers?.[key.toLowerCase()];
  if (Array.isArray(val)) return val[0];
  return typeof val === "string" && val.trim() ? val.trim() : undefined;
}

/**
 * Creates framework-agnostic Express route handlers backed by `createClinicalReviewService`.
 */
export function createReviewHandlers(
  service: ReturnType<typeof createClinicalReviewService>
) {
  return {
    async listQueue(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        let status: ReviewStatus | undefined;
        if (req.query.status !== undefined && req.query.status !== "") {
          if (
            typeof req.query.status !== "string" ||
            !VALID_REVIEW_STATUSES.has(req.query.status as ReviewStatus)
          ) {
            throw new ReviewWorkflowError(
              "INVALID_INPUT",
              `Invalid status filter: ${String(req.query.status)}`
            );
          }
          status = req.query.status as ReviewStatus;
        }

        let itemType: ReviewItemType | undefined;
        if (req.query.itemType !== undefined && req.query.itemType !== "") {
          if (
            typeof req.query.itemType !== "string" ||
            !VALID_REVIEW_ITEM_TYPES.has(req.query.itemType as ReviewItemType)
          ) {
            throw new ReviewWorkflowError(
              "INVALID_INPUT",
              `Invalid itemType filter: ${String(req.query.itemType)}`
            );
          }
          itemType = req.query.itemType as ReviewItemType;
        }
        const hasConflict =
          req.query.hasConflict === "true"
            ? true
            : req.query.hasConflict === "false"
              ? false
              : undefined;

        const result = await service.listQueue(actor, { status, itemType, hasConflict });
        res.status(200).json(result);
      } catch (err) {
        sendError(res, err);
      }
    },

    async getItemDetail(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const itemId = req.params.itemId ?? "";
        const result = await service.getItemDetail(actor, itemId);
        res.status(200).json(result);
      } catch (err) {
        sendError(res, err);
      }
    },

    async claimReview(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const item = await service.claimReview(actor, {
          itemId: req.params.itemId ?? "",
          expectedVersion: Number(req.body?.expectedVersion),
          idempotencyKey: headerValue(req.headers, "idempotency-key"),
        });
        res.status(200).json({ item });
      } catch (err) {
        sendError(res, err);
      }
    },

    async addNote(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const item = await service.addNote(actor, {
          itemId: req.params.itemId ?? "",
          expectedVersion: Number(req.body?.expectedVersion),
          note: typeof req.body?.note === "string" ? req.body.note : undefined,
          idempotencyKey: headerValue(req.headers, "idempotency-key"),
        });
        res.status(200).json({ item });
      } catch (err) {
        sendError(res, err);
      }
    },

    async requestRevision(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const item = await service.requestRevision(actor, {
          itemId: req.params.itemId ?? "",
          expectedVersion: Number(req.body?.expectedVersion),
          reason: typeof req.body?.reason === "string" ? req.body.reason : undefined,
          idempotencyKey: headerValue(req.headers, "idempotency-key"),
        });
        res.status(200).json({ item });
      } catch (err) {
        sendError(res, err);
      }
    },

    async resubmitForReview(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const item = await service.resubmitForReview(actor, {
          itemId: req.params.itemId ?? "",
          expectedVersion: Number(req.body?.expectedVersion),
          reason: typeof req.body?.reason === "string" ? req.body.reason : undefined,
          idempotencyKey: headerValue(req.headers, "idempotency-key"),
        });
        res.status(200).json({ item });
      } catch (err) {
        sendError(res, err);
      }
    },

    async rejectItem(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const item = await service.rejectItem(actor, {
          itemId: req.params.itemId ?? "",
          expectedVersion: Number(req.body?.expectedVersion),
          reason: typeof req.body?.reason === "string" ? req.body.reason : undefined,
          idempotencyKey: headerValue(req.headers, "idempotency-key"),
        });
        res.status(200).json({ item });
      } catch (err) {
        sendError(res, err);
      }
    },

    async approveItem(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const item = await service.approveItem(actor, {
          itemId: req.params.itemId ?? "",
          expectedVersion: Number(req.body?.expectedVersion),
          reason: typeof req.body?.reason === "string" ? req.body.reason : undefined,
          conflictAcknowledged: req.body?.conflictAcknowledged === true,
          idempotencyKey: headerValue(req.headers, "idempotency-key"),
        });
        res.status(200).json({ item });
      } catch (err) {
        sendError(res, err);
      }
    },

    async publishItem(req: ReviewRequestLike, res: ReviewResponseLike) {
      try {
        const actor = extractReviewerIdentity(req.user);
        const item = await service.publishItem(actor, {
          itemId: req.params.itemId ?? "",
          expectedVersion: Number(req.body?.expectedVersion),
          reason: typeof req.body?.reason === "string" ? req.body.reason : undefined,
          idempotencyKey: headerValue(req.headers, "idempotency-key"),
        });
        res.status(200).json({ item });
      } catch (err) {
        sendError(res, err);
      }
    },
  };
}
