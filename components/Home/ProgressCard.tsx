import React from 'react';
import { View, Text } from 'react-native';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import CircularProgress from '../ui/CircularProgress';
import { useRouter } from 'expo-router';

export default function ProgressCard({ globalAccuracy, totalAttempts }: any) {
  const router = useRouter();

  return (
    <AnimatedPressable onPress={() => router.push("/(tabs)/progress" as any)} className="mb-8">
      <View className="bg-surface-paper p-5 rounded-2xl shadow-sm border border-border-subtle flex-row items-center">
        <View className="mr-5">
          <CircularProgress progress={globalAccuracy / 100} size={70} strokeWidth={8} color="#005A6F" trackColor="#F5F5F5" />
        </View>

        <View className="flex-1 justify-center">
          <Text className="text-navy text-[10px] font-sans uppercase tracking-widest font-bold mb-1">Mastery Progress</Text>
          <Text className="text-navy text-lg font-serif-semibold mb-1 leading-tight">Nursing Core Knowledge</Text>
          <Text className="text-slate-body text-xs font-sans font-medium">
            {globalAccuracy}% Mastered • {totalAttempts} Attempts
          </Text>
        </View>
      </View>
    </AnimatedPressable>
  );
}
