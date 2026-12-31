import React, { memo } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { StructuredMessage } from '../../utils/api/askaiV2';
import { CitationCard } from './CitationCard';

interface ChatBubbleV2Props {
  item: StructuredMessage;
  isSameSender: boolean;
  feedbackMap: Record<string, string>;
  handleFeedback: (messageId: string, type: string) => void;
  formatTime: (timestamp: unknown) => string;
}

const ChatBubbleV2 = memo(({ item, isSameSender, feedbackMap, handleFeedback, formatTime }: ChatBubbleV2Props) => {
  const isUser = item.role === "user";

  const onFeedback = (type: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    handleFeedback(item.id, type);
  };

  const isSafetyRefusal = item.completionStatus === 'SAFETY_REFUSAL';
  const isMissingEvidence = item.evidenceState?.missingEvidence;
  const hasConflict = Boolean(item.conflict?.potentialConflict);
  const conflictNote =
    item.conflict?.conflictNote?.trim() ||
    "Conflicting clinical guidance was detected across retrieved sources. Please verify against current official guidelines before applying clinically.";

  const renderFormattedText = (text: string) => {
    let sanitizedText = text.replace(/\[CHUNK-[a-zA-Z0-9-]+\]/g, "");

    return sanitizedText.split('\n').map((line, index) => {
      if (line.startsWith('## ')) {
        return <Text key={index} className="text-text-primary text-[16px] font-bold mt-4 mb-2 tracking-tight font-sans">{line.replace('## ', '')}</Text>;
      } else if (line.startsWith('### ')) {
        return <Text key={index} className="text-accent-primary text-[14px] font-bold mt-3 mb-1 uppercase tracking-wider font-sans">{line.replace('### ', '')}</Text>;
      } else if (line.trim() === '---') {
        return <View key={index} className="h-[1px] bg-white/10 my-4" />;
      } else if (line.startsWith('- ')) {
        return (
          <View key={index} className="flex-row pl-1 mb-1.5 pr-2">
            <Text className="text-text-secondary mr-2 mt-0.5 font-bold font-sans">•</Text>
            <Text className="text-text-primary/90 text-[14px] leading-[22px] flex-1 font-sans">
               {line.substring(2)}
            </Text>
          </View>
        );
      } else if (line.trim() === '') {
        return <View key={index} className="h-1.5" />;
      } else {
        const parts = line.split(/(\*\*.*?\*\*|\[CIT-[a-zA-Z0-9-]+\])/g);
        return (
          <Text key={index} className="text-text-primary/90 text-[14.5px] leading-[24px] mb-0.5 font-sans">
            {parts.map((part, i) => {
              if (part.startsWith('**') && part.endsWith('**')) {
                return <Text key={i} className="font-bold text-text-primary font-sans">{part.slice(2, -2)}</Text>;
              }
              if (part.startsWith('[CIT-') && part.endsWith(']')) {
                const citationId = part.slice(1, -1);
                const hasCitation = item.citations?.find(c => c.citationId === citationId);
                if (hasCitation) {
                  return (
                    <Text key={i} className="text-accent-primary font-bold text-[11px] align-text-top bg-accent-primary/10 px-1 py-0.5 rounded font-sans">
                      [{item.citations.findIndex(c => c.citationId === citationId) + 1}]
                    </Text>
                  );
                }
                return null; 
              }
              return part;
            })}
          </Text>
        );
      }
    });
  };

  return (
    <Animated.View
      entering={FadeInUp.duration(400).springify()}
      className={`mb-2 w-full ${isUser ? 'items-end' : 'items-start'} ${isSameSender ? 'mt-0.5' : 'mt-3'}`}
    >
      {isUser ? (
        <View 
          className="bg-accent-primary px-5 py-3.5 shadow-sm max-w-[85%]"
          style={{ 
            borderTopLeftRadius: 24, 
            borderBottomLeftRadius: 24, 
            borderTopRightRadius: isSameSender ? 8 : 24, 
            borderBottomRightRadius: 8 
          }}
        >
          <Text className="text-text-inverse text-[15px] font-medium leading-[22px] tracking-tight font-sans">{item.content}</Text>
          <Text className="text-[10px] mt-1.5 self-end text-text-inverse/70 font-semibold tracking-wider font-sans">
            {formatTime(item.createdAt)}
          </Text>
        </View>
      ) : (
        <View 
          className={`p-5 shadow-sm border w-[95%] bg-surface-elevated ${
            isSafetyRefusal
              ? 'border-accent-urgent/50'
              : hasConflict
              ? 'border-amber-400/60'
              : 'border-white/10'
          }`}
          style={{
            borderTopRightRadius: 24, 
            borderBottomRightRadius: 24, 
            borderTopLeftRadius: isSameSender ? 8 : 24, 
            borderBottomLeftRadius: 8 
          }}
        >
          {hasConflict && (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              className="bg-amber-500/20 border border-amber-400/60 rounded-xl p-3 mb-4"
            >
              <View className="flex-row items-center gap-1.5">
                <Ionicons name="warning" size={16} color="#FBBF24" accessibilityElementsHidden />
                <Text className="text-amber-300 text-[12px] font-bold uppercase tracking-wider font-sans">
                  Clinical Conflict Warning
                </Text>
              </View>
              <Text className="text-amber-100/90 text-[12px] leading-4 mt-1 font-sans">
                {conflictNote}
              </Text>
            </View>
          )}

          {isMissingEvidence && !isSafetyRefusal && (
            <View className="bg-accent-warning/20 border border-accent-warning/50 rounded-xl p-3 mb-4">
              <Text className="text-accent-warning text-[12px] font-bold">
                ⚠ Limited Evidence Available
              </Text>
              <Text className="text-accent-warning/80 text-[12px] leading-4 mt-1">
                This response was generated without specific textbook evidence from our primary sources.
              </Text>
            </View>
          )}

          {isSafetyRefusal && (
            <View
              accessibilityRole="alert"
              accessibilityLiveRegion="assertive"
              className="bg-accent-urgent/20 border border-accent-urgent/50 rounded-xl p-3 mb-4"
            >
              <Text className="text-[#FCA5A5] text-[12px] font-bold uppercase tracking-wider">
                Safety Refusal
              </Text>
              <Text className="text-[#FECACA] text-[12px] leading-4 mt-1">
                NurseAI cannot provide unverified clinical data or specific medical advice for a patient scenario.
              </Text>
            </View>
          )}

          <View>{renderFormattedText(item.content)}</View>

          {item.completionStatus === 'TRUNCATED_TOKENS' && (
            <View className="mt-4 border-t border-white/10 pt-3">
               <Text className="text-text-secondary text-[12px] italic">
                 Response stopped due to length limits.
               </Text>
            </View>
          )}

          {item.citations && item.citations.length > 0 && (
            <View className="mt-5 pt-4 border-t border-white/10">
              <Text className="text-text-primary text-[12px] font-bold uppercase tracking-wider mb-3 font-sans">
                Evidence Sources
              </Text>
              {item.citations.map((cit, idx) => (
                <View key={cit.citationId} className="flex-row mb-3">
                  <Text className="text-accent-primary font-bold text-[13px] mr-2 mt-3 bg-accent-primary/10 px-2 py-1 rounded font-sans">[{idx + 1}]</Text>
                  <View className="flex-1">
                    <CitationCard citation={cit} />
                  </View>
                </View>
              ))}
            </View>
          )}

          <Text className="text-[10px] mt-3 self-end text-text-secondary font-bold tracking-wider uppercase font-sans">
            {formatTime(item.createdAt)}
          </Text>

          {/* FEEDBACK */}
          <View className="flex-row mt-4 gap-2 pt-3 border-t border-white/10">
            <TouchableOpacity
              disabled={!!feedbackMap[item.id]}
              onPress={() => onFeedback("helpful")}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel="Mark response as helpful"
              className={`${feedbackMap[item.id] ? 'opacity-40' : 'opacity-100'} bg-black/20 border border-white/10 py-1.5 rounded-full px-4`}
            >
              <Text className="text-[12px] text-text-secondary font-bold tracking-wide font-sans">
                {feedbackMap[item.id] === "helpful" ? "✅ Helpful" : "👍 Helpful"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={!!feedbackMap[item.id]}
              onPress={() => onFeedback("not_helpful")}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel="Mark response as unhelpful"
              className={`${feedbackMap[item.id] ? 'opacity-40' : 'opacity-100'} bg-black/20 border border-white/10 py-1.5 rounded-full px-4`}
            >
              <Text className="text-[12px] text-text-secondary font-bold tracking-wide font-sans">
                {feedbackMap[item.id] === "not_helpful" ? "❌ Not Helpful" : "👎 Unhelpful"}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </Animated.View>
  );
});

ChatBubbleV2.displayName = "ChatBubbleV2";

export default ChatBubbleV2;
