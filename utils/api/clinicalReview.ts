/**
 * Client API adapter for NurseAI M3 Human Clinical Review Workflow.
 * Always authenticates with a Firebase ID token; role authorization is
 * enforced strictly on the backend from verified token custom claims.
 */
import { API_BASE_URL } from "../config";

export type ClientReviewStatus =
  | "REVIEW_REQUIRED"
  | "UNDER_REVIEW"
  | "REVISION_REQUESTED"
  | "HUMAN_VERIFIED"
  | "REJECTED"
  | "PUBLISHED";

export interface ClientReviewCitation {
  sourceId: string;
  title: string;
  sourceUrl: string;
  organization?: string;
  publicationDate?: string;
}

export interface ClientReviewNote {
  noteId: string;
  authorUid: string;
  authorRole: string;
  text: string;
  createdAt: string;
}

export interface ClientReviewItem {
  itemId: string;
  itemType: "KNOWLEDGE_CHUNK" | "NORCET_QUESTION";
  refId: string;
  title: string;
  status: ClientReviewStatus;
  published: boolean;
  version: number;
  citations: ClientReviewCitation[];
  evidence?: {
    text: string;
    subject?: string;
    topic?: string;
    legalClearance: string;
  };
  question?: {
    stem: string;
    options: string[];
    correctOptionIndex: number;
    explanation?: string;
    origin: string;
  };
  hasConflict: boolean;
  conflictNote?: string;
  notes: ClientReviewNote[];
  updatedAt: string;
}

export interface ClientReviewQueueSummary {
  total: number;
  byStatus: Record<ClientReviewStatus, number>;
  withConflicts: number;
  publishedCount: number;
}

export interface ClientReviewAuditEvent {
  eventId: string;
  action: string;
  actorUid: string;
  actorRoles: string[];
  previousStatus: ClientReviewStatus | null;
  newStatus: ClientReviewStatus;
  reason?: string;
  timestamp: string;
}

export interface ClientReviewVersionSnapshot {
  snapshotId: string;
  version: number;
  status: ClientReviewStatus;
  published: boolean;
  action: string;
  actorUid: string;
  timestamp: string;
}

async function requestJson<T>(
  path: string,
  idToken: string,
  init: RequestInit = {}
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${idToken}`,
      ...(init.headers ?? {}),
    },
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof body?.error === "string" ? body.error : `Request failed (${response.status})`;
    const err = new Error(message) as Error & { statusCode?: number; code?: string };
    err.statusCode = response.status;
    err.code = body?.code;
    throw err;
  }
  return body as T;
}

export async function fetchReviewQueue(
  idToken: string,
  params?: {
    status?: ClientReviewStatus;
    itemType?: "KNOWLEDGE_CHUNK" | "NORCET_QUESTION";
    hasConflict?: boolean;
  }
): Promise<{ items: ClientReviewItem[]; summary: ClientReviewQueueSummary }> {
  const query = new URLSearchParams();
  if (params?.status) query.set("status", params.status);
  if (params?.itemType) query.set("itemType", params.itemType);
  if (typeof params?.hasConflict === "boolean") {
    query.set("hasConflict", String(params.hasConflict));
  }
  const qs = query.toString();
  return requestJson(`/review/queue${qs ? `?${qs}` : ""}`, idToken);
}

export async function fetchReviewItemDetail(
  idToken: string,
  itemId: string
): Promise<{
  item: ClientReviewItem;
  auditHistory: ClientReviewAuditEvent[];
  versionHistory: ClientReviewVersionSnapshot[];
  auditIntegrityValid: boolean;
}> {
  return requestJson(`/review/items/${encodeURIComponent(itemId)}`, idToken);
}

export async function submitReviewAction(
  idToken: string,
  itemId: string,
  action: "claim" | "notes" | "revision" | "resubmit" | "reject" | "approve" | "publish",
  payload: {
    expectedVersion: number;
    reason?: string;
    note?: string;
    conflictAcknowledged?: boolean;
    idempotencyKey?: string;
  }
): Promise<{ item: ClientReviewItem }> {
  const headers: Record<string, string> = {};
  if (payload.idempotencyKey) headers["Idempotency-Key"] = payload.idempotencyKey;

  return requestJson(`/review/items/${encodeURIComponent(itemId)}/${action}`, idToken, {
    method: "POST",
    headers,
    body: JSON.stringify({
      expectedVersion: payload.expectedVersion,
      reason: payload.reason,
      note: payload.note,
      conflictAcknowledged: payload.conflictAcknowledged,
    }),
  });
}
