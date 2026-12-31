/**
 * M3 — Human Clinical Review Workflow & Governance Contracts
 *
 * Strict clinical governance invariants:
 *   AI_GENERATED -> REVIEW_REQUIRED -> UNDER_REVIEW
 *     -> REVISION_REQUESTED (resubmitted back to REVIEW_REQUIRED)
 *     -> REJECTED (never published)
 *     -> HUMAN_VERIFIED (CLINICAL_REVIEWER only, citations required)
 *     -> PUBLISHED (CLINICAL_REVIEWER only, after HUMAN_VERIFIED)
 *
 * An ordinary ADMIN is explicitly NOT a qualified CLINICAL_REVIEWER.
 */

export type ClinicalRole =
  | "STUDENT"
  | "REVIEWER"
  | "CLINICAL_REVIEWER"
  | "ADMIN";

export type ReviewStatus =
  | "REVIEW_REQUIRED"
  | "UNDER_REVIEW"
  | "REVISION_REQUESTED"
  | "HUMAN_VERIFIED"
  | "REJECTED"
  | "PUBLISHED";

export type ReviewItemType = "KNOWLEDGE_CHUNK" | "NORCET_QUESTION";

export type ReviewActionType =
  | "CREATED"
  | "CLAIMED"
  | "NOTE_ADDED"
  | "REVISION_REQUESTED"
  | "RESUBMITTED"
  | "REJECTED"
  | "APPROVED"
  | "PUBLISHED";

export interface ReviewerIdentity {
  uid: string;
  displayName?: string;
  roles: ClinicalRole[];
  /** Optional credential reference for qualified clinical reviewers (e.g., RN/INC ID). */
  qualificationRef?: string;
}

export interface ReviewCitation {
  sourceId: string;
  title: string;
  sourceUrl: string;
  organization?: string;
  publicationDate?: string;
  pmid?: string;
  doi?: string;
  documentVersion?: string;
}

export interface ReviewEvidencePreview {
  chunkId?: string;
  text: string;
  subject?: string;
  topic?: string;
  contentType?: string;
  legalClearance: "CLEARED" | "PENDING" | "RESTRICTED";
}

export interface ReviewQuestionPreview {
  stem: string;
  options: string[];
  correctOptionIndex: number;
  explanation?: string;
  difficulty?: string;
  cognitiveLevel?: string;
  questionFormat?: string;
  origin: "AI_GENERATED" | "OFFICIAL_PYQ" | "HUMAN_AUTHORED";
  legalClearance?: "CLEARED" | "PENDING" | "RESTRICTED";
}

export interface ReviewNote {
  noteId: string;
  authorUid: string;
  authorRole: ClinicalRole;
  text: string;
  createdAt: string;
}

export interface ClinicalReviewItem {
  itemId: string;
  itemType: ReviewItemType;
  refId: string; // chunkId or questionId
  title: string;
  status: ReviewStatus;
  published: boolean;
  version: number; // Monotonic optimistic concurrency version
  contentHash: string;
  citations: ReviewCitation[];
  evidence?: ReviewEvidencePreview;
  question?: ReviewQuestionPreview;
  hasConflict: boolean;
  conflictNote?: string;
  conflictingItemIds?: string[];
  assignedReviewerUid?: string;
  approvedByUid?: string;
  approvedAt?: string;
  publishedByUid?: string;
  publishedAt?: string;
  rejectionReason?: string;
  revisionReason?: string;
  notes: ReviewNote[];
  createdAt: string;
  updatedAt: string;
}

export interface ReviewAuditEvent {
  eventId: string;
  itemId: string;
  action: ReviewActionType;
  actorUid: string;
  actorRoles: ClinicalRole[];
  previousStatus: ReviewStatus | null;
  newStatus: ReviewStatus;
  itemVersion: number;
  reason?: string;
  conflictAcknowledged?: boolean;
  timestamp: string;
  previousEventHash: string; // "GENESIS" for first event on an item
  eventHash: string;
}

export interface ReviewVersionSnapshot {
  snapshotId: string;
  itemId: string;
  version: number;
  status: ReviewStatus;
  published: boolean;
  contentHash: string;
  actorUid: string;
  action: ReviewActionType;
  timestamp: string;
}

export type ReviewErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "INVALID_TRANSITION"
  | "MISSING_CITATIONS"
  | "LEGAL_CLEARANCE_REQUIRED"
  | "CONFLICT_NOT_ACKNOWLEDGED"
  | "MISSING_REASON"
  | "CONCURRENCY_CONFLICT"
  | "CONTENT_HASH_MISMATCH"
  | "INVALID_INPUT";

export class ReviewWorkflowError extends Error {
  public readonly code: ReviewErrorCode;
  public readonly statusCode: number;

  constructor(code: ReviewErrorCode, message: string, statusCode?: number) {
    super(message);
    this.name = "ReviewWorkflowError";
    this.code = code;
    this.statusCode = statusCode ?? defaultStatusForCode(code);
  }
}

function defaultStatusForCode(code: ReviewErrorCode): number {
  switch (code) {
    case "UNAUTHENTICATED":
      return 401;
    case "FORBIDDEN":
      return 403;
    case "NOT_FOUND":
      return 404;
    case "INVALID_TRANSITION":
    case "CONCURRENCY_CONFLICT":
    case "CONTENT_HASH_MISMATCH":
      return 409;
    case "MISSING_CITATIONS":
    case "LEGAL_CLEARANCE_REQUIRED":
    case "CONFLICT_NOT_ACKNOWLEDGED":
    case "MISSING_REASON":
    case "INVALID_INPUT":
      return 400;
  }
}

export const ALL_CLINICAL_ROLES: readonly ClinicalRole[] = [
  "STUDENT",
  "REVIEWER",
  "CLINICAL_REVIEWER",
  "ADMIN",
];

/**
 * Allowed lifecycle transitions. Any transition not explicitly listed is rejected.
 */
export const ALLOWED_REVIEW_TRANSITIONS: Record<ReviewStatus, readonly ReviewStatus[]> = {
  REVIEW_REQUIRED: ["UNDER_REVIEW"],
  UNDER_REVIEW: ["REVISION_REQUESTED", "REJECTED", "HUMAN_VERIFIED"],
  REVISION_REQUESTED: ["REVIEW_REQUIRED"],
  HUMAN_VERIFIED: ["PUBLISHED", "REVISION_REQUESTED", "REJECTED"],
  REJECTED: [],
  PUBLISHED: [],
};

/**
 * Role permission matrix:
 * - ADMIN is NOT granted clinical approval or publication rights.
 * - Only CLINICAL_REVIEWER may approve (HUMAN_VERIFIED) or publish (PUBLISHED).
 */
export const ROLE_PERMISSIONS = {
  VIEW_QUEUE: new Set<ClinicalRole>(["REVIEWER", "CLINICAL_REVIEWER", "ADMIN"]),
  CLAIM_REVIEW: new Set<ClinicalRole>(["REVIEWER", "CLINICAL_REVIEWER"]),
  ADD_NOTE: new Set<ClinicalRole>(["REVIEWER", "CLINICAL_REVIEWER", "ADMIN"]),
  REQUEST_REVISION: new Set<ClinicalRole>(["REVIEWER", "CLINICAL_REVIEWER"]),
  RESUBMIT: new Set<ClinicalRole>(["REVIEWER", "CLINICAL_REVIEWER", "ADMIN"]),
  REJECT: new Set<ClinicalRole>(["REVIEWER", "CLINICAL_REVIEWER"]),
  APPROVE_CLINICAL: new Set<ClinicalRole>(["CLINICAL_REVIEWER"]),
  PUBLISH_CLINICAL: new Set<ClinicalRole>(["CLINICAL_REVIEWER"]),
} as const;

export type ReviewPermission = keyof typeof ROLE_PERMISSIONS;

export function hasReviewPermission(
  actor: ReviewerIdentity | null | undefined,
  permission: ReviewPermission
): boolean {
  if (!actor || !actor.uid || !Array.isArray(actor.roles)) return false;
  const allowed = ROLE_PERMISSIONS[permission];
  return actor.roles.some((role) => allowed.has(role));
}

export function isCitationValid(citation: ReviewCitation): boolean {
  return (
    typeof citation?.sourceId === "string" &&
    citation.sourceId.trim().length > 0 &&
    typeof citation?.title === "string" &&
    citation.title.trim().length > 0 &&
    typeof citation?.sourceUrl === "string" &&
    /^https?:\/\//i.test(citation.sourceUrl.trim())
  );
}

export const SHA256_HEX_REGEX = /^[a-f0-9]{64}$/i;

export function isValidSha256Hex(value: unknown): value is string {
  return typeof value === "string" && SHA256_HEX_REGEX.test(value);
}

/**
 * Strict SHA-256 contentHash validator for newly created/ingested review items.
 * Rejects missing, prefixed (e.g. "sha256:..."), or non-64-hex values.
 */
export function assertValidSha256ContentHash(
  contentHash: unknown,
  context?: string
): asserts contentHash is string {
  if (!isValidSha256Hex(contentHash)) {
    const label = context ? ` (${context})` : "";
    throw new ReviewWorkflowError(
      "INVALID_INPUT",
      `Invalid SHA-256 contentHash${label}: expected exactly 64 hexadecimal characters.`
    );
  }
}
