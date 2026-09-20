import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { useRouter } from 'expo-router';

export default function QuickActions({ recommendedTopic }: { recommendedTopic: string }) {
  const router = useRouter();

  return (
    <View className="mb-10 mt-2">
      <Text className="text-navy text-[10px] font-sans uppercase tracking-[0.2em] font-bold mb-4 px-1">Active Learning Loop</Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="overflow-visible -mx-4 px-4 pb-4">

        {/* Learn */}
        <AnimatedPressable onPress={() => router.push("/(tabs)/learn" as any)} className="mr-4 w-64">
          <View className="bg-surface-paper p-5 rounded-2xl shadow-sm border border-border-subtle h-full justify-between">
            <View>
              <View className="w-8 h-8 rounded-full bg-state-learning/10 items-center justify-center mb-3">
                <Text className="text-state-learning text-xs">📖</Text>
              </View>
              <Text className="text-slate-body text-[10px] font-sans uppercase tracking-widest font-semibold mb-1">Learn</Text>
              <Text className="text-navy text-lg font-serif-semibold mb-4" numberOfLines={1}>Knowledge Base</Text>
            </View>
            <View className="self-start bg-state-learning px-5 py-2.5 rounded-full mt-2">
              <Text className="text-surface-paper font-sans font-bold text-xs uppercase tracking-wider">Explore</Text>
            </View>
          </View>
        </AnimatedPressable>

        {/* Practice */}
        <AnimatedPressable
          onPress={() => router.push({ pathname: "/quiz" as any, params: { type: "pyq", topic: recommendedTopic } })}
          className="mr-4 w-64"
        >
          <View className="bg-surface-paper p-5 rounded-2xl shadow-sm border border-border-subtle h-full justify-between">
            <View>
              <View className="w-8 h-8 rounded-full bg-state-practice/10 items-center justify-center mb-3">
                <Text className="text-state-practice text-xs">🎯</Text>
              </View>
              <Text className="text-slate-body text-[10px] font-sans uppercase tracking-widest font-semibold mb-1">Practice</Text>
              <Text className="text-navy text-lg font-serif-semibold mb-4" numberOfLines={1}>{recommendedTopic || "Core Concepts"}</Text>
            </View>
            <View className="self-start bg-state-practice px-5 py-2.5 rounded-full mt-2">
              <Text className="text-surface-paper font-sans font-bold text-xs uppercase tracking-wider">Take Quiz</Text>
            </View>
          </View>
        </AnimatedPressable>

        {/* Review */}
        <AnimatedPressable
          onPress={() => router.push({ pathname: "/practice-session" as any, params: { isReviewSession: "true" } })}
          className="mr-4 w-64"
        >
          <View className="bg-surface-paper p-5 rounded-2xl shadow-sm border border-border-subtle h-full justify-between">
            <View>
              <View className="w-8 h-8 rounded-full bg-state-review/20 items-center justify-center mb-3">
                <Text className="text-state-review text-xs">🔄</Text>
              </View>
              <Text className="text-slate-body text-[10px] font-sans uppercase tracking-widest font-semibold mb-1">Review</Text>
              <Text className="text-navy text-lg font-serif-semibold mb-4" numberOfLines={1}>Spaced Repetition</Text>
            </View>
            <View className="self-start bg-state-review px-5 py-2.5 rounded-full mt-2">
              <Text className="text-surface-charcoal font-sans font-bold text-xs uppercase tracking-wider">Start Review</Text>
            </View>
          </View>
        </AnimatedPressable>

      </ScrollView>
    </View>
  );
}
