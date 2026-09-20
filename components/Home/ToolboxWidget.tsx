import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { AnimatedPressable } from '../ui/AnimatedPressable';
import { useRouter } from 'expo-router';

export default function ToolboxWidget() {
  const router = useRouter();

  const tools = [
    { title: "IV Drip Rate", subtitle: "Fluid Mgmt", color: "bg-status-verified/20", border: "border-status-verified", text: "text-navy", icon: "💧" },
    { title: "GCS Scale", subtitle: "Neurology", color: "bg-surface-cream", border: "border-border-subtle", text: "text-navy", icon: "🧠" },
    { title: "Dosage", subtitle: "Pharmacology", color: "bg-state-clinical/10", border: "border-state-clinical/30", text: "text-navy", icon: "💊" },
  ];

  return (
    <View className="mb-20">
      <View className="flex-row justify-between items-center mb-4 px-1">
        <Text className="text-navy text-[10px] font-sans uppercase tracking-[0.2em] font-bold">Clinical Toolbox</Text>
        <AnimatedPressable onPress={() => router.push("/(tabs)/toolbox" as any)}>
          <Text className="text-state-learning text-[11px] font-sans font-bold tracking-wider uppercase">View All</Text>
        </AnimatedPressable>
      </View>
      
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="overflow-visible -mx-4 px-4 pb-4">
        {tools.map((tool, i) => (
          <AnimatedPressable key={i} onPress={() => router.push("/(tabs)/toolbox" as any)} className="mr-3">
            <View className={`w-36 h-36 rounded-2xl p-4 justify-between border ${tool.border} ${tool.color} shadow-sm`}>
              <View className="bg-surface-paper w-10 h-10 rounded-full items-center justify-center shadow-sm">
                <Text className="text-lg">{tool.icon}</Text>
              </View>
              <View>
                <Text className={`${tool.text} font-serif-semibold text-base leading-tight mb-1`} numberOfLines={1}>{tool.title}</Text>
                <Text className={`${tool.text} font-sans text-[10px] opacity-70 uppercase tracking-wider font-semibold`}>{tool.subtitle}</Text>
              </View>
            </View>
          </AnimatedPressable>
        ))}
      </ScrollView>
    </View>
  );
}
