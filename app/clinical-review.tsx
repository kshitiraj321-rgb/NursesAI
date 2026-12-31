import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { auth } from "../firebase";
import { AppScreen } from "../components/ui/AppScreen";
import { AppHeader } from "../components/ui/AppHeader";
import { PrimaryButton } from "../components/ui/PrimaryButton";
import {
  fetchReviewItemDetail,
  fetchReviewQueue,
  submitReviewAction,
  type ClientReviewAuditEvent,
  type ClientReviewItem,
  type ClientReviewQueueSummary,
  type ClientReviewStatus,
  type ClientReviewVersionSnapshot,
} from "../utils/api/clinicalReview";

const STATUS_FILTERS: (ClientReviewStatus | "ALL")[] = [
  "ALL",
  "REVIEW_REQUIRED",
  "UNDER_REVIEW",
  "REVISION_REQUESTED",
  "HUMAN_VERIFIED",
  "REJECTED",
  "PUBLISHED",
];

function statusBadgeStyle(status: ClientReviewStatus): { bg: string; text: string } {
  switch (status) {
    case "PUBLISHED":
    case "HUMAN_VERIFIED":
      return { bg: "bg-[#10B981]/20 border-[#4EDEA3]/40", text: "text-[#4EDEA3]" };
    case "UNDER_REVIEW":
      return { bg: "bg-[#00A2E6]/20 border-[#89CEFF]/40", text: "text-[#89CEFF]" };
    case "REVISION_REQUESTED":
      return { bg: "bg-[#F59E0B]/20 border-[#FBBF24]/40", text: "text-[#FBBF24]" };
    case "REJECTED":
      return { bg: "bg-[#93000A]/30 border-[#FFB4AB]/40", text: "text-[#FFB4AB]" };
    default:
      return { bg: "bg-[#202B36] border-[#3C4A42]", text: "text-[#BBCABF]" };
  }
}

export default function ClinicalReviewScreen() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ClientReviewStatus | "ALL">("ALL");
  const [items, setItems] = useState<ClientReviewItem[]>([]);
  const [summary, setSummary] = useState<ClientReviewQueueSummary | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailItem, setDetailItem] = useState<ClientReviewItem | null>(null);
  const [auditHistory, setAuditHistory] = useState<ClientReviewAuditEvent[]>([]);
  const [versionHistory, setVersionHistory] = useState<ClientReviewVersionSnapshot[]>([]);
  const [auditValid, setAuditValid] = useState<boolean>(true);

  const [reasonText, setReasonText] = useState("");
  const [conflictAck, setConflictAck] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const getToken = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) throw new Error("Sign in required to access the clinical review queue.");
    return user.getIdToken();
  }, []);

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetchReviewQueue(
        token,
        statusFilter === "ALL" ? undefined : { status: statusFilter }
      );
      setItems(res.items);
      setSummary(res.summary);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load clinical review queue. Backend authorization may be required."
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, statusFilter]);

  const loadDetail = useCallback(
    async (itemId: string) => {
      setSelectedId(itemId);
      setDetailLoading(true);
      setActionMessage(null);
      setActionError(null);
      setConflictAck(false);
      setReasonText("");
      try {
        const token = await getToken();
        const detail = await fetchReviewItemDetail(token, itemId);
        setDetailItem(detail.item);
        setAuditHistory(detail.auditHistory);
        setVersionHistory(detail.versionHistory);
        setAuditValid(detail.auditIntegrityValid);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Failed to load item details.");
      } finally {
        setDetailLoading(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    let active = true;
    const run = async () => {
      try {
        const user = auth.currentUser;
        if (!user) {
          throw new Error("Sign in required to access the clinical review queue.");
        }
        const token = await user.getIdToken();
        const res = await fetchReviewQueue(
          token,
          statusFilter === "ALL" ? undefined : { status: statusFilter }
        );
        if (!active) return;
        setItems(res.items);
        setSummary(res.summary);
        setError(null);
      } catch (err) {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : "Unable to load clinical review queue. Backend authorization may be required."
        );
      } finally {
        if (active) setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [statusFilter]);

  const runAction = async (
    action: "claim" | "notes" | "revision" | "resubmit" | "reject" | "approve" | "publish"
  ) => {
    if (!detailItem) return;
    setActionBusy(true);
    setActionMessage(null);
    setActionError(null);
    try {
      const token = await getToken();
      await submitReviewAction(token, detailItem.itemId, action, {
        expectedVersion: detailItem.version,
        reason: reasonText.trim() || undefined,
        note: action === "notes" ? reasonText.trim() : undefined,
        conflictAcknowledged: conflictAck,
        idempotencyKey: `${detailItem.itemId}_${action}_v${detailItem.version}`,
      });
      setActionMessage(`Action "${action.toUpperCase()}" recorded and audited.`);
      await Promise.all([loadQueue(), loadDetail(detailItem.itemId)]);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Review action rejected by governance rules."
      );
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <AppScreen scrollable edges={["top", "bottom"]}>
      <AppHeader
        title="Clinical Review Queue"
        subtitle="Human clinical governance for RAG evidence & NORCET questions"
        showBack
      />

      {/* Governance Notice */}
      <View
        className="bg-[#16212B] border border-[#FBBF24]/40 rounded-2xl p-4 mb-4"
        accessibilityRole="text"
      >
        <Text className="text-[#FBBF24] text-[11px] font-bold uppercase tracking-widest mb-1">
          Strict Clinical Governance
        </Text>
        <Text className="text-[#D8E4F2] text-xs leading-5">
          AI-generated content never self-approves. Only authorized Clinical Reviewers can
          approve (HUMAN_VERIFIED) and publish (PUBLISHED). Ordinary admins cannot bypass
          clinical review. Missing citations block approval.
        </Text>
      </View>

      {/* Queue Summary */}
      {summary && (
        <View className="flex-row flex-wrap gap-2 mb-4">
          <View className="bg-[#16212B] border border-[#1F3144] rounded-xl px-3.5 py-2.5 min-w-[30%] flex-1">
            <Text className="text-[#94A3B8] text-[10px] uppercase font-bold">Total</Text>
            <Text className="text-[#D8E4F2] text-lg font-bold">{summary.total}</Text>
          </View>
          <View className="bg-[#16212B] border border-[#1F3144] rounded-xl px-3.5 py-2.5 min-w-[30%] flex-1">
            <Text className="text-[#94A3B8] text-[10px] uppercase font-bold">Pending</Text>
            <Text className="text-[#FBBF24] text-lg font-bold">
              {summary.byStatus.REVIEW_REQUIRED}
            </Text>
          </View>
          <View className="bg-[#16212B] border border-[#1F3144] rounded-xl px-3.5 py-2.5 min-w-[30%] flex-1">
            <Text className="text-[#94A3B8] text-[10px] uppercase font-bold">Conflicts</Text>
            <Text className="text-[#FFB4AB] text-lg font-bold">{summary.withConflicts}</Text>
          </View>
          <View className="bg-[#16212B] border border-[#1F3144] rounded-xl px-3.5 py-2.5 min-w-[30%] flex-1">
            <Text className="text-[#94A3B8] text-[10px] uppercase font-bold">Published</Text>
            <Text className="text-[#4EDEA3] text-lg font-bold">{summary.publishedCount}</Text>
          </View>
        </View>
      )}

      {/* Status Filter Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        className="mb-4"
        contentContainerStyle={{ gap: 8 }}
      >
        {STATUS_FILTERS.map((status) => {
          const active = statusFilter === status;
          return (
            <TouchableOpacity
              key={status}
              onPress={() => setStatusFilter(status)}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`Filter by ${status}`}
              className={`px-3.5 py-2 rounded-full border ${
                active
                  ? "bg-[#4EDEA3]/20 border-[#4EDEA3]"
                  : "bg-[#16212B] border-[#1F3144]"
              }`}
            >
              <Text
                className={`text-[11px] font-bold ${
                  active ? "text-[#4EDEA3]" : "text-[#94A3B8]"
                }`}
              >
                {status.replace(/_/g, " ")}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      {/* Queue List */}
      {loading ? (
        <View className="py-10 items-center">
          <ActivityIndicator color="#4EDEA3" />
          <Text className="text-[#94A3B8] text-xs mt-2">Loading review queue...</Text>
        </View>
      ) : error ? (
        <View className="bg-[#93000A]/20 border border-[#FFB4AB]/40 rounded-2xl p-4 mb-4">
          <Text className="text-[#FFB4AB] text-xs font-semibold mb-1">Access Notice</Text>
          <Text className="text-[#D8E4F2] text-xs leading-5 mb-3">{error}</Text>
          <PrimaryButton label="Retry" onPress={() => void loadQueue()} />
        </View>
      ) : items.length === 0 ? (
        <View className="bg-[#16212B] border border-[#1F3144] rounded-2xl p-6 mb-4 items-center">
          <Text className="text-[#D8E4F2] text-sm font-semibold">No items in this view</Text>
          <Text className="text-[#94A3B8] text-xs mt-1 text-center">
            Items awaiting review will appear here once ingested or generated.
          </Text>
        </View>
      ) : (
        <View className="gap-3 mb-5">
          {items.map((item) => {
            const badge = statusBadgeStyle(item.status);
            const selected = item.itemId === selectedId;
            return (
              <TouchableOpacity
                key={item.itemId}
                onPress={() => void loadDetail(item.itemId)}
                accessibilityRole="button"
                accessibilityLabel={`Inspect ${item.title}`}
                className={`bg-[#16212B] rounded-2xl p-4 border ${
                  selected ? "border-[#4EDEA3]" : "border-[#1F3144]"
                }`}
              >
                <View className="flex-row items-center justify-between mb-2">
                  <Text className="text-[#89CEFF] text-[10px] font-bold uppercase tracking-wider">
                    {item.itemType === "KNOWLEDGE_CHUNK" ? "Evidence Chunk" : "NORCET Question"} • v
                    {item.version}
                  </Text>
                  <View className={`px-2 py-0.5 rounded-full border ${badge.bg}`}>
                    <Text className={`text-[10px] font-bold ${badge.text}`}>
                      {item.status.replace(/_/g, " ")}
                    </Text>
                  </View>
                </View>

                <Text className="text-[#D8E4F2] text-sm font-semibold mb-2" numberOfLines={2}>
                  {item.title}
                </Text>

                <View className="flex-row flex-wrap gap-2">
                  <Text className="text-[#94A3B8] text-[11px]">
                    Citations: {item.citations.length}
                  </Text>
                  <Text className="text-[#94A3B8] text-[11px]">
                    Published: {item.published ? "Yes" : "No"}
                  </Text>
                  {item.hasConflict && (
                    <Text className="text-[#FFB4AB] text-[11px] font-bold">
                      Conflict Flagged
                    </Text>
                  )}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}

      {/* Detail Inspection Panel */}
      {selectedId && (
        <View className="bg-[#121D27] border border-[#2A3F55] rounded-2xl p-4 mb-8">
          {detailLoading || !detailItem ? (
            <ActivityIndicator color="#4EDEA3" />
          ) : (
            <>
              <Text className="text-[#4EDEA3] text-[11px] font-bold uppercase tracking-widest mb-1">
                Inspection & Decision Panel
              </Text>
              <Text className="text-[#D8E4F2] text-base font-bold mb-1">
                {detailItem.title}
              </Text>
              <Text className="text-[#94A3B8] text-[11px] mb-3">
                ID: {detailItem.itemId} • Version: v{detailItem.version} • Audit Chain:{" "}
                {auditValid ? "INTACT" : "INTEGRITY FAILURE"}
              </Text>

              {detailItem.hasConflict && (
                <View className="bg-[#93000A]/30 border border-[#FFB4AB]/50 rounded-xl p-3 mb-3">
                  <Text className="text-[#FFB4AB] text-xs font-bold mb-1">
                    Conflicting Evidence Surfaced
                  </Text>
                  <Text className="text-[#D8E4F2] text-xs leading-5 mb-2">
                    {detailItem.conflictNote ||
                      "Conflicting clinical guidance detected across retrieved sources."}
                  </Text>
                  <TouchableOpacity
                    onPress={() => setConflictAck((v) => !v)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: conflictAck }}
                    className="flex-row items-center gap-2"
                  >
                    <View
                      className={`w-4 h-4 rounded border ${
                        conflictAck
                          ? "bg-[#4EDEA3] border-[#4EDEA3]"
                          : "border-[#94A3B8]"
                      }`}
                    />
                    <Text className="text-[#D8E4F2] text-xs">
                      I have reviewed and acknowledge the conflicting evidence
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              {detailItem.evidence && (
                <View className="bg-[#16212B] border border-[#1F3144] rounded-xl p-3 mb-3">
                  <Text className="text-[#89CEFF] text-[10px] font-bold uppercase mb-1">
                    Evidence Text ({detailItem.evidence.legalClearance})
                  </Text>
                  <Text className="text-[#D8E4F2] text-xs leading-5">
                    {detailItem.evidence.text}
                  </Text>
                </View>
              )}

              {detailItem.question && (
                <View className="bg-[#16212B] border border-[#1F3144] rounded-xl p-3 mb-3">
                  <Text className="text-[#89CEFF] text-[10px] font-bold uppercase mb-1">
                    Question Preview ({detailItem.question.origin})
                  </Text>
                  <Text className="text-[#D8E4F2] text-xs font-semibold mb-2">
                    {detailItem.question.stem}
                  </Text>
                  {detailItem.question.options.map((opt, idx) => (
                    <Text
                      key={idx}
                      className={`text-xs mb-1 ${
                        idx === detailItem.question!.correctOptionIndex
                          ? "text-[#4EDEA3] font-semibold"
                          : "text-[#94A3B8]"
                      }`}
                    >
                      {String.fromCharCode(65 + idx)}. {opt}
                    </Text>
                  ))}
                  {detailItem.question.explanation && (
                    <Text className="text-[#BBCABF] text-xs mt-2">
                      Explanation: {detailItem.question.explanation}
                    </Text>
                  )}
                </View>
              )}

              {/* Citations */}
              <View className="bg-[#16212B] border border-[#1F3144] rounded-xl p-3 mb-3">
                <Text className="text-[#C0C1FF] text-[10px] font-bold uppercase mb-1">
                  Citations ({detailItem.citations.length})
                </Text>
                {detailItem.citations.length === 0 ? (
                  <Text className="text-[#FFB4AB] text-xs">
                    Missing citations — clinical approval is BLOCKED until valid provenance is
                    attached.
                  </Text>
                ) : (
                  detailItem.citations.map((cit, idx) => (
                    <View key={idx} className="mb-1.5">
                      <Text className="text-[#D8E4F2] text-xs font-semibold">
                        {cit.title}
                      </Text>
                      <Text className="text-[#94A3B8] text-[11px]">
                        {cit.sourceId} • {cit.sourceUrl}
                      </Text>
                    </View>
                  ))
                )}
              </View>

              {/* Reviewer Note / Reason */}
              <TextInput
                value={reasonText}
                onChangeText={setReasonText}
                placeholder="Reviewer note or reason (required for revision / reject)..."
                placeholderTextColor="#64748B"
                multiline
                className="bg-[#09141E] border border-[#2A3F55] rounded-xl px-3 py-2.5 text-[#D8E4F2] text-xs mb-3 min-h-[60px]"
                accessibilityLabel="Reviewer note or decision reason"
              />

              {actionMessage && (
                <Text className="text-[#4EDEA3] text-xs mb-3">{actionMessage}</Text>
              )}
              {actionError && (
                <Text className="text-[#FFB4AB] text-xs mb-3 font-semibold">{actionError}</Text>
              )}

              {/* Governance Action Controls */}
              <View className="flex-row flex-wrap gap-2 mb-4">
                <TouchableOpacity
                  disabled={actionBusy}
                  onPress={() => void runAction("claim")}
                  className="bg-[#202B36] border border-[#89CEFF]/40 px-3 py-2 rounded-xl"
                >
                  <Text className="text-[#89CEFF] text-xs font-bold">Claim</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={actionBusy}
                  onPress={() => void runAction("notes")}
                  className="bg-[#202B36] border border-[#2A3F55] px-3 py-2 rounded-xl"
                >
                  <Text className="text-[#D8E4F2] text-xs font-bold">Add Note</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={actionBusy}
                  onPress={() => void runAction("revision")}
                  className="bg-[#F59E0B]/20 border border-[#FBBF24]/50 px-3 py-2 rounded-xl"
                >
                  <Text className="text-[#FBBF24] text-xs font-bold">Request Revision</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={actionBusy}
                  onPress={() => void runAction("resubmit")}
                  className="bg-[#202B36] border border-[#C0C1FF]/40 px-3 py-2 rounded-xl"
                >
                  <Text className="text-[#C0C1FF] text-xs font-bold">Resubmit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={actionBusy}
                  onPress={() => void runAction("reject")}
                  className="bg-[#93000A]/30 border border-[#FFB4AB]/50 px-3 py-2 rounded-xl"
                >
                  <Text className="text-[#FFB4AB] text-xs font-bold">Reject</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={actionBusy}
                  onPress={() => void runAction("approve")}
                  className="bg-[#10B981]/20 border border-[#4EDEA3] px-3 py-2 rounded-xl"
                >
                  <Text className="text-[#4EDEA3] text-xs font-bold">
                    Approve (Clinical Reviewer)
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  disabled={actionBusy}
                  onPress={() => void runAction("publish")}
                  className="bg-[#4EDEA3] px-3 py-2 rounded-xl"
                >
                  <Text className="text-[#003824] text-xs font-bold">Publish</Text>
                </TouchableOpacity>
              </View>

              {/* Audit History */}
              <Text className="text-[#94A3B8] text-[10px] font-bold uppercase tracking-wider mb-1.5">
                Immutable Audit History ({auditHistory.length})
              </Text>
              {auditHistory.map((evt) => (
                <View key={evt.eventId} className="border-l-2 border-[#4EDEA3]/40 pl-3 mb-2">
                  <Text className="text-[#D8E4F2] text-xs font-semibold">
                    {evt.action} • {evt.previousStatus ?? "NEW"} → {evt.newStatus}
                  </Text>
                  <Text className="text-[#94A3B8] text-[10px]">
                    Actor: {evt.actorUid} ({evt.actorRoles.join(", ")}) • {evt.timestamp}
                  </Text>
                  {evt.reason && (
                    <Text className="text-[#BBCABF] text-[11px]">{evt.reason}</Text>
                  )}
                </View>
              ))}

              {/* Version History */}
              <Text className="text-[#94A3B8] text-[10px] font-bold uppercase tracking-wider mt-3 mb-1.5">
                Version History ({versionHistory.length})
              </Text>
              {versionHistory.map((ver) => (
                <Text key={ver.snapshotId} className="text-[#94A3B8] text-[11px] mb-1">
                  v{ver.version} • {ver.status} • {ver.action} • Published:{" "}
                  {ver.published ? "Yes" : "No"}
                </Text>
              ))}
            </>
          )}
        </View>
      )}
    </AppScreen>
  );
}
