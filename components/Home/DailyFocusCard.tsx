import React from 'react';
import { View, Text } from 'react-native';
import { AnimatedPressable } from '../ui/AnimatedPressable';

export default function DailyFocusCard({ recommendedTopic, mistakeCount, onPress }: any) {
  const isMistakeFocus = mistakeCount > 0;

  return (
    <AnimatedPressable onPress={onPress} className="mb-6">
      <View className={`p-6 rounded-2xl ${isMistakeFocus ? 'bg-accent-urgent' : 'bg-accent-primary'} shadow-md`}>
        <Text className="text-text-inverse/80 text-[10px] font-sans uppercase tracking-[0.2em] font-bold mb-2">
          Recommended Next Action
        </Text>

        {isMistakeFocus ? (
          <View>
            <Text className="text-text-inverse text-xl font-serif-semibold mb-1">Review Mistakes (Immediate Focus)</Text>
            <Text className="text-text-inverse/90 text-sm font-sans mb-5">{mistakeCount} concepts require active resolution.</Text>
            <View className="self-start bg-black/10 px-6 py-2.5 rounded-full">
              <Text className="text-text-inverse font-sans font-bold text-xs uppercase tracking-wider">Start Review</Text>
            </View>
          </View>
        ) : (
          <View>
            <Text className="text-text-inverse text-xl font-serif-semibold mb-1">
              {recommendedTopic || "Continue Your Learning"}
            </Text>
            <Text className="text-text-inverse/90 text-sm font-sans mb-5">Focus on your weakest identified areas.</Text>
            <View className="self-start bg-black/10 px-6 py-2.5 rounded-full">
              <Text className="text-text-inverse font-sans font-bold text-xs uppercase tracking-wider">Start Practice</Text>
            </View>
          </View>
        )}
      </View>
    </AnimatedPressable>
  );
}
