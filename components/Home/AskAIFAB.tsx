import React from 'react';
import { TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export default function AskAIFAB({ onPress }: { onPress: () => void }) {
  return (
    <TouchableOpacity 
      onPress={onPress}
      activeOpacity={0.8}
      className="absolute bottom-6 right-6 w-16 h-16 bg-surface-elevated rounded-full items-center justify-center border border-white/10 z-50"
      style={{
        shadowColor: "#000000",
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.4,
        shadowRadius: 16,
        elevation: 10,
      }}
    >
      <Ionicons name="sparkles" size={24} color="#86EFAC" />
    </TouchableOpacity>
  );
}
