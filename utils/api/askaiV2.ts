import axios from "axios";
import { auth } from "../../firebase";
import { getApiUrl } from "../config";

export type CompletionState = 
  | "COMPLETE" 
  | "TRUNCATED_TOKENS" 
  | "MALFORMED_JSON" 
  | "MISSING_CITATION" 
  | "INSUFFICIENT_EVIDENCE" 
  | "SAFETY_REFUSAL";

export interface EvidenceState {
  isAiGenerated: boolean;
  missingEvidence: boolean;
  safetyState: "SAFE" | "UNSAFE";
}

export interface CitationRecord {
  citationId: string;
  chunkId: string;
  provenance: any;
}

export interface ConflictMetadata {
  potentialConflict: boolean;
  conflictNote?: string;
}

export interface ResponseEnvelope {
  answer: string;
  citations: CitationRecord[];
  isComplete: boolean;
  completionStatus: CompletionState;
  evidenceState: EvidenceState;
  conflict?: ConflictMetadata;
}

export interface StructuredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  apiVersion: "v2";
  citations: CitationRecord[];
  completionStatus: CompletionState;
  evidenceState: EvidenceState;
  conflict?: ConflictMetadata;
  createdAt?: any;
  mode?: string;
}

export interface SanitizedChatMessage {
  role: "user" | "assistant";
  content: string;
}

const ASK_AI_V2_TIMEOUT_MS = 35000;

export const sanitizeAskAIV2Messages = (messages: unknown): SanitizedChatMessage[] => {
  if (!Array.isArray(messages)) {
    return [];
  }

  return messages
    .filter(
      (msg): msg is { role: "user" | "assistant"; content: string } =>
        Boolean(msg) &&
        typeof msg === "object" &&
        ((msg as { role?: unknown }).role === "user" ||
          (msg as { role?: unknown }).role === "assistant") &&
        typeof (msg as { content?: unknown }).content === "string" &&
        (msg as { content: string }).content.trim().length > 0
    )
    .map((msg) => ({
      role: msg.role,
      content: msg.content.trim(),
    }));
};

export const fetchAskAIV2 = async (messages: any[], mode: string): Promise<StructuredMessage> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("User is not authenticated");
  }

  const token = await user.getIdToken();
  if (!token) {
    throw new Error("Failed to retrieve auth token");
  }

  const sanitizedMessages = sanitizeAskAIV2Messages(messages);
  if (Array.isArray(messages) && messages.length > 0 && sanitizedMessages.length === 0) {
    throw new Error("At least one valid user or assistant message is required");
  }

  const response = await axios.post(
    getApiUrl("/ask-v2"),
    {
      messages: sanitizedMessages,
      mode,
    },
    {
      headers: { Authorization: `Bearer ${token}` },
      timeout: ASK_AI_V2_TIMEOUT_MS,
    }
  );

  const envelope = response.data as ResponseEnvelope;

  // Validate minimum client-side shape
  if (!envelope || typeof envelope.answer !== "string") {
    throw new Error("Malformed ResponseEnvelope: missing answer");
  }
  if (!envelope.completionStatus) {
    throw new Error("Malformed ResponseEnvelope: missing completionStatus");
  }

  const conflict: ConflictMetadata | undefined =
    envelope.conflict && typeof envelope.conflict.potentialConflict === "boolean"
      ? {
          potentialConflict: envelope.conflict.potentialConflict,
          ...(typeof envelope.conflict.conflictNote === "string" &&
          envelope.conflict.conflictNote.trim().length > 0
            ? { conflictNote: envelope.conflict.conflictNote.trim() }
            : {}),
        }
      : undefined;

  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-ai-v2`,
    role: "assistant",
    content: envelope.answer,
    apiVersion: "v2",
    citations: envelope.citations || [],
    completionStatus: envelope.completionStatus,
    evidenceState: envelope.evidenceState || {
      isAiGenerated: true,
      missingEvidence: true,
      safetyState: "UNSAFE",
    },
    ...(conflict ? { conflict } : {}),
    mode,
  };
};
