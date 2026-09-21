import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { useRouter } from 'expo-router';

export default function ToolboxWidget() {
  const router = useRouter();

  const tools = [
    { title: "IV Drip Rate", subtitle: "Fluid Mgmt", color: "bg-surface-elevated", border: "border-white/10", text: "text-text-primary", icon: "💧" },
    { title: "GCS Scale", subtitle: "Neurology", color: "bg-surface-elevated", border: "border-white/10", text: "text-text-primary", icon: "🧠" },
    { title: "Dosage", subtitle: "Pharmacology", color: "bg-surface-elevated", border: "border-white/10", text: "text-text-primary", icon: "💊" },
  ];

  return (
    <View className="mb-20">
      <View className="flex-row justify-between items-center mb-4 px-1">
        <Text className="text-text-secondary text-[10px] font-sans uppercase tracking-[0.2em] font-bold">Clinical Toolbox</Text>
        <AnimatedPressable onPress={() => router.push("/(tabs)/toolbox" as any)}>
          <Text className="text-accent-primary text-[11px] font-sans font-bold tracking-wider uppercase">View All</Text>
        </AnimatedPressable>
      </View>
      
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="overflow-visible -mx-4 px-4 pb-4">
        {tools.map((tool, i) => (
          <AnimatedPressable key={i} onPress={() => router.push("/(tabs)/toolbox" as any)} className="mr-3">
            <View className={`w-36 h-36 rounded-2xl p-4 justify-between border ${tool.border} ${tool.color}`}>
              <View className="bg-surface-card w-10 h-10 rounded-full items-center justify-center border border-white/5">
                <Text className="text-lg">{tool.icon}</Text>
              </View>
              <View>
                <Text className={`${tool.text} font-serif-semibold text-base leading-tight mb-1`} numberOfLines={1}>{tool.title}</Text>
                <Text className={`text-text-secondary font-sans text-[10px] uppercase tracking-wider font-semibold`}>{tool.subtitle}</Text>
              </View>
            </View>
          </AnimatedPressable>
        ))}
      </ScrollView>
    </View>
  );
}
