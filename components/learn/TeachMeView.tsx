import React from "react";
import { View, Text, ScrollView } from "react-native";
import type { Topic, Concept } from "../../data/types/knowledge";
import { TrustBadge } from "./TrustBadge";

/**
 * TeachMeView — Guided Concept Summary
 *
 * Displays a static, structured summary derived directly from the topic/concept
 * knowledge records. Does not perform a live AI call or simulate latency.
 */
interface TeachMeViewProps {
  topic: Topic;
  concept?: Concept;
}

export function TeachMeView({ topic, concept }: TeachMeViewProps) {
  const verificationStatus = concept?.meta?.verificationStatus ?? topic.meta.verificationStatus;
  const source = concept?.meta?.source ?? topic.meta.source;
  const summaryText = concept
    ? concept.content
    : topic.quickRevision?.definition;

  const keyPoints = concept?.keyTakeaways ?? [];
  const nursingActions = !concept ? topic.quickRevision?.nursingManagement ?? [] : [];
  const redFlags = !concept ? topic.quickRevision?.redFlags ?? [] : [];
  const recallPrompt = !concept ? topic.quickRevision?.thirtySecondRecall : undefined;

  return (
    <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
      {/* ── Header Banner ──────────────────────────────────────────── */}
      <View className="bg-surface dark:bg-slate-800 border border-border-subtle dark:border-slate-700 p-4 rounded-xl mb-3">
        <View className="flex-row items-center justify-between mb-1.5">
          <Text className="text-clinical-blue dark:text-sky-400 font-bold text-xs uppercase tracking-wide flex-1 mr-2">
            Guided Concept Summary
          </Text>
          <TrustBadge status={verificationStatus} size="sm" />
        </View>
        <Text className="text-navy dark:text-white font-semibold text-sm mb-1">
          {topic.name}
          {concept ? ` › ${concept.title}` : ""}
        </Text>
        <Text className="text-slate-500 dark:text-slate-400 text-xs leading-5">
          Static reference summary derived from your study topic — not a live AI response.
        </Text>
      </View>

      {/* ── Core Summary ───────────────────────────────────────────── */}
      <View className="bg-surface dark:bg-slate-800 p-4 rounded-xl border border-border-subtle dark:border-slate-700 mb-3">
        <Text className="text-navy dark:text-slate-200 font-bold text-xs uppercase tracking-wider mb-2">
          {concept ? concept.title : "Overview"}
        </Text>
        <Text className="text-slate-600 dark:text-slate-300 text-xs leading-5">
          {summaryText ||
            "No structured summary is available for this selection yet. Review the core topic notes and practice questions."}
        </Text>
      </View>

      {/* ── Key Takeaways ──────────────────────────────────────────── */}
      {keyPoints.length > 0 && (
        <View className="bg-surface dark:bg-slate-800 p-4 rounded-xl border border-border-subtle dark:border-slate-700 mb-3">
          <Text className="text-navy dark:text-slate-200 font-bold text-xs uppercase tracking-wider mb-2">
            Key Takeaways
          </Text>
          {keyPoints.map((point, idx) => (
            <Text key={idx} className="text-slate-600 dark:text-slate-300 text-xs leading-5 mb-1">
              • {point}
            </Text>
          ))}
        </View>
      )}

      {/* ── Nursing Management (Topic Fallback) ───────────────────── */}
      {nursingActions.length > 0 && (
        <View className="bg-surface dark:bg-slate-800 p-4 rounded-xl border border-border-subtle dark:border-slate-700 mb-3">
          <Text className="text-navy dark:text-slate-200 font-bold text-xs uppercase tracking-wider mb-2">
            Nursing Management
          </Text>
          {nursingActions.map((item, idx) => (
            <Text key={idx} className="text-slate-600 dark:text-slate-300 text-xs leading-5 mb-1">
              • {item}
            </Text>
          ))}
        </View>
      )}

      {/* ── Red Flags (Topic Fallback) ────────────────────────────── */}
      {redFlags.length > 0 && (
        <View className="bg-amber-50 dark:bg-amber-950/30 p-4 rounded-xl border border-amber-200 dark:border-amber-800/60 mb-3">
          <Text className="text-amber-800 dark:text-amber-300 font-bold text-xs uppercase tracking-wider mb-2">
            Red Flags
          </Text>
          {redFlags.map((flag, idx) => (
            <Text key={idx} className="text-amber-900 dark:text-amber-200 text-xs leading-5 mb-1">
              • {flag}
            </Text>
          ))}
        </View>
      )}

      {/* ── 30-Second Recall (Topic Fallback) ─────────────────────── */}
      {recallPrompt ? (
        <View className="bg-warm-bg dark:bg-slate-900 p-4 rounded-xl border border-border-subtle dark:border-slate-700 mb-3">
          <Text className="text-slate-500 dark:text-slate-400 font-bold text-xs uppercase tracking-wider mb-1">
            Quick Recall Prompt
          </Text>
          <Text className="text-navy dark:text-slate-200 text-xs leading-5">
            {recallPrompt}
          </Text>
        </View>
      ) : null}

      {/* ── Provenance Footer ──────────────────────────────────────── */}
      <View className="px-1 mb-6">
        <Text className="text-muted dark:text-slate-500 text-[10px] italic">
          {source ? `Source: ${source}. ` : ""}
          Reference content only; always verify clinical decisions against current institutional protocols.
        </Text>
      </View>
    </ScrollView>
  );
}
