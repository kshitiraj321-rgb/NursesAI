import React from 'react';
import { TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function AskAIFAB({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity 
      onPress={onPress}
      activeOpacity={0.8}
      className="absolute bottom-6 right-6 w-16 h-16 bg-state-learning rounded-full items-center justify-center shadow-lg border-2 border-surface-paper z-50"
      style={{
        shadowColor: "#005A6F",
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.35,
        shadowRadius: 12,
        elevation: 8,
      }}
    >
      <Ionicons name="sparkles" size={24} color="#FFFFFF" />
    </TouchableOpacity>
  );
}
